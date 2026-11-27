use base64::prelude::*;
use image::imageops::FilterType;
use image::ImageReader;
use napi::bindgen_prelude::*;
use std::io::Cursor;

const SMALL_IMAGE_SKIP_BYTES: usize = 160 * 1024;

#[napi(object)]
pub struct RustCompressedImage {
    pub data: Buffer,
    pub width: u32,
    pub height: u32,
    pub mime: String,
    pub size: u32,
}

fn format_to_mime(fmt: Option<image::ImageFormat>) -> &'static str {
    match fmt {
        Some(image::ImageFormat::Png) => "image/png",
        Some(image::ImageFormat::WebP) => "image/webp",
        _ => "image/jpeg",
    }
}

fn has_effective_alpha(img: &image::DynamicImage) -> bool {
    if !img.color().has_alpha() {
        return false;
    }
    let rgba = img.to_rgba8();
    rgba.pixels().any(|p| p.0[3] < 255)
}

fn encode_compressed_internal(
    img: &image::DynamicImage,
    use_webp: bool,
    quality: u8,
) -> Result<Vec<u8>> {
    let mut out_bytes = Vec::new();
    let mut out_cursor = Cursor::new(&mut out_bytes);
    if use_webp {
        img.write_to(&mut out_cursor, image::ImageFormat::WebP)
            .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to encode WebP: {}", e)))?;
    } else {
        let rgb = img.to_rgb8();
        let mut encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out_cursor, quality);
        encoder
            .encode_image(&rgb)
            .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to encode JPEG: {}", e)))?;
    }
    Ok(out_bytes)
}

#[napi]
pub fn compress_image_native(
    data: Buffer,
    max_width: u32,
    max_height: u32,
    quality: Option<u32>,
    format: Option<String>,
) -> Result<RustCompressedImage> {
    let raw = data.as_ref();
    let stripped = internal_strip_metadata_bytes(raw, None);
    let cursor = Cursor::new(&stripped);
    let reader = ImageReader::new(cursor)
        .with_guessed_format()
        .map_err(|e| Error::new(Status::InvalidArg, format!("Failed to read image header: {}", e)))?;

    let guessed_format = reader.format();
    let img = reader
        .decode()
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to decode image: {}", e)))?;

    let (w, h) = (img.width(), img.height());
    let needs_resize = (max_width > 0 && w > max_width) || (max_height > 0 && h > max_height);
    if !needs_resize && stripped.len() <= SMALL_IMAGE_SKIP_BYTES && format.is_none() {
        let size = stripped.len() as u32;
        return Ok(RustCompressedImage {
            data: stripped.into(),
            width: w,
            height: h,
            mime: format_to_mime(guessed_format).to_string(),
            size,
        });
    }

    let resized = if needs_resize {
        let target_w = if max_width > 0 { max_width } else { w };
        let target_h = if max_height > 0 { max_height } else { h };
        img.resize(target_w, target_h, FilterType::Lanczos3)
    } else {
        img
    };

    let (use_webp, mime) = match format.as_deref().map(|s| s.to_ascii_lowercase()).as_deref() {
        Some("webp") => (true, "image/webp".to_string()),
        Some("jpeg") | Some("jpg") => (false, "image/jpeg".to_string()),
        _ => {
            if guessed_format == Some(image::ImageFormat::WebP) || has_effective_alpha(&resized) {
                (true, "image/webp".to_string())
            } else {
                (false, "image/jpeg".to_string())
            }
        }
    };

    let q = quality.unwrap_or(85).clamp(1, 100) as u8;
    let out_bytes = encode_compressed_internal(&resized, use_webp, q)?;

    if !needs_resize && out_bytes.len() >= stripped.len() && format.is_none() {
        let size = stripped.len() as u32;
        return Ok(RustCompressedImage {
            data: stripped.into(),
            width: w,
            height: h,
            mime: format_to_mime(guessed_format).to_string(),
            size,
        });
    }

    let final_width = resized.width();
    let final_height = resized.height();
    let size = out_bytes.len() as u32;

    Ok(RustCompressedImage {
        data: out_bytes.into(),
        width: final_width,
        height: final_height,
        mime,
        size,
    })
}

#[napi]
pub fn compress_avatar_native(
    data: Buffer,
    max_size: Option<u32>,
    quality: Option<u32>,
) -> Result<RustCompressedImage> {
    let raw = data.as_ref();
    let stripped = internal_strip_metadata_bytes(raw, None);
    let cursor = Cursor::new(&stripped);
    let reader = ImageReader::new(cursor)
        .with_guessed_format()
        .map_err(|e| Error::new(Status::InvalidArg, format!("Failed to read avatar header: {}", e)))?;

    let guessed_format = reader.format();
    let img = reader
        .decode()
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to decode avatar: {}", e)))?;

    let target = max_size.unwrap_or(512).clamp(128, 1024);
    let (w, h) = (img.width(), img.height());
    let needs_resize = w > target || h > target;
    let is_compact_web_format = matches!(
        guessed_format,
        Some(image::ImageFormat::Jpeg) | Some(image::ImageFormat::WebP)
    );

    if !needs_resize && is_compact_web_format && stripped.len() <= SMALL_IMAGE_SKIP_BYTES {
        let size = stripped.len() as u32;
        return Ok(RustCompressedImage {
            data: stripped.into(),
            width: w,
            height: h,
            mime: format_to_mime(guessed_format).to_string(),
            size,
        });
    }

    let resized = if needs_resize {
        img.resize(target, target, FilterType::Lanczos3)
    } else {
        img
    };

    let has_alpha = has_effective_alpha(&resized);
    let q = quality.unwrap_or(88).clamp(60, 96) as u8;
    let out_bytes = encode_compressed_internal(&resized, has_alpha, q)?;
    let mime = if has_alpha { "image/webp" } else { "image/jpeg" }.to_string();

    if !needs_resize && is_compact_web_format && out_bytes.len() >= stripped.len() {
        let size = stripped.len() as u32;
        return Ok(RustCompressedImage {
            data: stripped.into(),
            width: w,
            height: h,
            mime: format_to_mime(guessed_format).to_string(),
            size,
        });
    }

    let final_width = resized.width();
    let final_height = resized.height();
    let size = out_bytes.len() as u32;

    Ok(RustCompressedImage {
        data: out_bytes.into(),
        width: final_width,
        height: final_height,
        mime,
        size,
    })
}

#[napi]
pub fn generate_blur_preview(data: Buffer, thumb_size: Option<u32>) -> Result<String> {
    let cursor = Cursor::new(data.as_ref());
    let reader = ImageReader::new(cursor)
        .with_guessed_format()
        .map_err(|e| Error::new(Status::InvalidArg, format!("Failed to read image header: {}", e)))?;

    let decoded = reader
        .decode()
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to decode image: {}", e)))?;

    let size = thumb_size.unwrap_or(24).clamp(8, 128);
    let thumb = decoded.thumbnail(size, size);
    let blurred = thumb.blur(2.0);

    let mut out_bytes = Vec::new();
    let mut out_cursor = Cursor::new(&mut out_bytes);

    let mut encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out_cursor, 60);
    encoder
        .encode_image(&blurred)
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to encode blur preview: {}", e)))?;

    let b64 = BASE64_STANDARD.encode(&out_bytes);
    Ok(format!("data:image/jpeg;base64,{}", b64))
}

#[napi]
pub fn resize_image(data: Buffer, max_width: u32, max_height: u32, quality: Option<u32>) -> Result<Buffer> {
    let cursor = Cursor::new(data.as_ref());
    let img = ImageReader::new(cursor)
        .with_guessed_format()
        .map_err(|e| Error::new(Status::InvalidArg, format!("Failed to read image header: {}", e)))?
        .decode()
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to decode image: {}", e)))?;

    let (w, h) = (img.width(), img.height());
    let resized = if w > max_width || h > max_height {
        img.thumbnail(max_width, max_height)
    } else {
        img
    };

    let mut out_bytes = Vec::new();
    let q = quality.unwrap_or(85).clamp(1, 100) as u8;
    let mut out_cursor = Cursor::new(&mut out_bytes);

    let mut encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out_cursor, q);
    encoder
        .encode_image(&resized)
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to encode image: {}", e)))?;

    Ok(out_bytes.into())
}

fn internal_strip_jpeg_exif(bytes: &[u8]) -> Vec<u8> {
    if bytes.len() < 4 || bytes[0] != 0xFF || bytes[1] != 0xD8 {
        return bytes.to_vec();
    }
    let mut out = Vec::with_capacity(bytes.len());
    out.extend_from_slice(&[0xFF, 0xD8]);
    let mut offset = 2usize;

    while offset < bytes.len() {
        if offset + 1 >= bytes.len() {
            break;
        }
        if bytes[offset] != 0xFF {
            out.extend_from_slice(&bytes[offset..]);
            break;
        }
        let marker = bytes[offset + 1];
        offset += 2;

        if marker == 0xD9 || marker == 0xDA {
            out.extend_from_slice(&bytes[offset - 2..]);
            break;
        }
        if marker == 0x00 || (marker >= 0xD0 && marker <= 0xD7) || marker == 0x01 {
            out.extend_from_slice(&bytes[offset - 2..offset]);
            continue;
        }
        if offset + 2 > bytes.len() {
            break;
        }
        let segment_len = u16::from_be_bytes([bytes[offset], bytes[offset + 1]]) as usize;
        if segment_len < 2 || offset + segment_len > bytes.len() {
            out.extend_from_slice(&bytes[offset - 2..]);
            break;
        }
        let is_metadata = (marker >= 0xE1 && marker <= 0xEF) || marker == 0xFE;
        if !is_metadata {
            out.extend_from_slice(&bytes[offset - 2..offset + segment_len]);
        }
        offset += segment_len;
    }

    if out.len() <= 2 {
        bytes.to_vec()
    } else {
        out
    }
}

fn internal_strip_png_metadata(bytes: &[u8]) -> Vec<u8> {
    const PNG_SIG: [u8; 8] = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
    if bytes.len() < 8 || bytes[..8] != PNG_SIG {
        return bytes.to_vec();
    }
    let mut out = Vec::with_capacity(bytes.len());
    out.extend_from_slice(&PNG_SIG);
    let mut offset = 8usize;

    while offset + 8 <= bytes.len() {
        let length = u32::from_be_bytes([
            bytes[offset],
            bytes[offset + 1],
            bytes[offset + 2],
            bytes[offset + 3],
        ]) as usize;
        let chunk_type = &bytes[offset + 4..offset + 8];
        let total_chunk = 12usize.saturating_add(length);
        if offset + total_chunk > bytes.len() {
            break;
        }
        let is_meta = matches!(
            chunk_type,
            b"eXIf" | b"tEXt" | b"zTXt" | b"iTXt" | b"tIME" | b"pHYs"
        );
        if !is_meta {
            out.extend_from_slice(&bytes[offset..offset + total_chunk]);
        }
        offset += total_chunk;
        if chunk_type == b"IEND" {
            break;
        }
    }

    if out.len() <= 8 {
        bytes.to_vec()
    } else {
        out
    }
}

pub fn internal_strip_metadata_bytes(bytes: &[u8], mime_hint: Option<&str>) -> Vec<u8> {
    if bytes.len() >= 2 && bytes[0] == 0xFF && bytes[1] == 0xD8 {
        return internal_strip_jpeg_exif(bytes);
    }
    if bytes.len() >= 8 && bytes[..8] == [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A] {
        return internal_strip_png_metadata(bytes);
    }
    if let Some(m) = mime_hint {
        let lower = m.to_ascii_lowercase();
        if lower.contains("jpeg") || lower.contains("jpg") {
            return internal_strip_jpeg_exif(bytes);
        }
        if lower.contains("png") {
            return internal_strip_png_metadata(bytes);
        }
    }
    bytes.to_vec()
}

#[napi]
pub fn rust_strip_exif_buffer(data: Buffer, mime: Option<String>) -> Result<Buffer> {
    let cleaned = internal_strip_metadata_bytes(data.as_ref(), mime.as_deref());
    Ok(cleaned.into())
}

#[napi(object)]
pub struct RustPreparedImageFile {
    pub output_path: String,
    pub width: u32,
    pub height: u32,
    pub mime: String,
    pub size: u32,
    pub blur_preview: Option<String>,
    pub encrypted: bool,
}

#[napi]
pub fn rust_prepare_image_file(
    source_path: String,
    dest_path: String,
    max_width: Option<u32>,
    max_height: Option<u32>,
    quality: Option<u32>,
    format: Option<String>,
    encryption_key_hex: Option<String>,
    include_blur: Option<bool>,
) -> Result<RustPreparedImageFile> {
    let raw_bytes = std::fs::read(&source_path)
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to read image file: {}", e)))?;

    let ext_mime = match std::path::Path::new(&source_path)
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("png") => Some("image/png"),
        Some("jpg") | Some("jpeg") => Some("image/jpeg"),
        Some("webp") => Some("image/webp"),
        _ => None,
    };

    let stripped = internal_strip_metadata_bytes(&raw_bytes, ext_mime);
    let mw = max_width.unwrap_or(0);
    let mh = max_height.unwrap_or(0);

    let (final_bytes, width, height, mime, blur_preview) = if stripped.len() > SMALL_IMAGE_SKIP_BYTES && (mw > 0 || mh > 0 || format.is_some()) {
        let compressed = compress_image_native(stripped.into(), mw, mh, quality, format)?;
        let blur = if include_blur.unwrap_or(true) {
            generate_blur_preview(compressed.data.as_ref().to_vec().into(), Some(24)).ok()
        } else {
            None
        };
        (
            compressed.data.to_vec(),
            compressed.width,
            compressed.height,
            compressed.mime,
            blur,
        )
    } else {
        let cursor = Cursor::new(&stripped);
        let reader = ImageReader::new(cursor)
            .with_guessed_format()
            .map_err(|e| Error::new(Status::InvalidArg, format!("Failed to read image header: {}", e)))?;
        let fmt = reader.format();
        let img = reader
            .decode()
            .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to decode image: {}", e)))?;
        let w = img.width();
        let h = img.height();
        let blur = if include_blur.unwrap_or(true) {
            let thumb = img.thumbnail(24, 24).blur(2.0);
            let mut b_bytes = Vec::new();
            let mut b_cursor = Cursor::new(&mut b_bytes);
            let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut b_cursor, 60);
            if enc.encode_image(&thumb).is_ok() {
                Some(format!("data:image/jpeg;base64,{}", BASE64_STANDARD.encode(&b_bytes)))
            } else {
                None
            }
        } else {
            None
        };
        let detected_mime = match fmt {
            Some(image::ImageFormat::Png) => "image/png",
            Some(image::ImageFormat::WebP) => "image/webp",
            _ => "image/jpeg",
        }
        .to_string();
        (stripped, w, h, detected_mime, blur)
    };

    if let Some(parent) = std::path::Path::new(&dest_path).parent() {
        if !parent.as_os_str().is_empty() {
            let _ = std::fs::create_dir_all(parent);
        }
    }

    let plain_size = final_bytes.len() as u32;
    let encrypted = if let Some(key_hex) = encryption_key_hex.filter(|k| !k.trim().is_empty()) {
        let enc_buf = crate::crypto::encrypt_file(final_bytes.into(), key_hex)?;
        std::fs::write(&dest_path, enc_buf.as_ref())
            .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to write encrypted image: {}", e)))?;
        true
    } else {
        std::fs::write(&dest_path, &final_bytes)
            .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to write image: {}", e)))?;
        false
    };

    Ok(RustPreparedImageFile {
        output_path: dest_path,
        width,
        height,
        mime,
        size: plain_size,
        blur_preview,
        encrypted,
    })
}
