use napi::bindgen_prelude::*;
use std::collections::HashMap;
use std::fs::File;
use std::io::Read;
use std::sync::RwLock;
use flate2::read::GzDecoder;

static TGS_CACHE: RwLock<Option<HashMap<String, String>>> = RwLock::new(None);

fn get_cache() -> &'static RwLock<Option<HashMap<String, String>>> {
    &TGS_CACHE
}

fn internal_decompress_tgs_bytes(bytes: &[u8]) -> std::io::Result<String> {
    let mut decoder = GzDecoder::new(bytes);
    let mut decompressed = String::new();
    match decoder.read_to_string(&mut decompressed) {
        Ok(_) => Ok(decompressed),
        Err(_) => {
            let mut deflate_decoder = flate2::read::DeflateDecoder::new(bytes);
            let mut deflated = String::new();
            match deflate_decoder.read_to_string(&mut deflated) {
                Ok(_) => Ok(deflated),
                Err(_) => {
                    String::from_utf8(bytes.to_vec())
                        .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))
                }
            }
        }
    }
}

#[napi]
pub fn rust_decompress_tgs(data: Buffer) -> Result<String> {
    internal_decompress_tgs_bytes(data.as_ref())
        .map_err(|e| Error::new(Status::GenericFailure, format!("TGS decompression failed: {}", e)))
}

#[napi]
pub fn rust_load_tgs_file(file_path: String) -> Result<String> {
    {
        if let Ok(guard) = get_cache().read() {
            if let Some(map) = guard.as_ref() {
                if let Some(cached) = map.get(&file_path) {
                    return Ok(cached.clone());
                }
            }
        }
    }

    let mut file = File::open(&file_path)
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to open {}: {}", file_path, e)))?;
    let mut buffer = Vec::new();
    file.read_to_end(&mut buffer)
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to read {}: {}", file_path, e)))?;

    let json_str = internal_decompress_tgs_bytes(&buffer)
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to decompress {}: {}", file_path, e)))?;

    if let Ok(mut guard) = get_cache().write() {
        if guard.is_none() {
            *guard = Some(HashMap::with_capacity(512));
        }
        if let Some(map) = guard.as_mut() {
            map.insert(file_path, json_str.clone());
        }
    }

    Ok(json_str)
}

#[napi]
pub fn rust_batch_load_tgs(file_paths: Vec<String>) -> Result<u32> {
    let mut loaded_count = 0u32;
    for path in file_paths {
        if let Ok(guard) = get_cache().read() {
            if let Some(map) = guard.as_ref() {
                if map.contains_key(&path) {
                    continue;
                }
            }
        }

        if let Ok(mut file) = File::open(&path) {
            let mut buffer = Vec::new();
            if file.read_to_end(&mut buffer).is_ok() {
                if let Ok(json_str) = internal_decompress_tgs_bytes(&buffer) {
                    if let Ok(mut guard) = get_cache().write() {
                        if guard.is_none() {
                            *guard = Some(HashMap::with_capacity(512));
                        }
                        if let Some(map) = guard.as_mut() {
                            map.insert(path, json_str);
                            loaded_count += 1;
                        }
                    }
                }
            }
        }
    }
    Ok(loaded_count)
}

#[napi]
pub fn rust_clear_tgs_cache() -> Result<bool> {
    if let Ok(mut guard) = get_cache().write() {
        if let Some(map) = guard.as_mut() {
            map.clear();
        }
    }
    Ok(true)
}

#[napi]
pub fn rust_search_emojis(catalog_json: String, query: String) -> Result<String> {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return Ok(catalog_json);
    }

    let parsed: Vec<serde_json::Value> = serde_json::from_str(&catalog_json)
        .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid JSON: {}", e)))?;

    let filtered: Vec<&serde_json::Value> = parsed
        .iter()
        .filter(|item| {
            if let Some(name) = item.get("name").and_then(|v| v.as_str()) {
                if name.to_lowercase().contains(&q) {
                    return true;
                }
            }
            if let Some(ch) = item.get("char").and_then(|v| v.as_str()) {
                if ch == q {
                    return true;
                }
            }
            if let Some(keywords) = item.get("keywords").and_then(|v| v.as_array()) {
                for kw in keywords {
                    if let Some(kws) = kw.as_str() {
                        if kws.to_lowercase().contains(&q) {
                            return true;
                        }
                    }
                }
            }
            false
        })
        .collect();

    serde_json::to_string(&filtered)
        .map_err(|e| Error::new(Status::GenericFailure, format!("Serialization failed: {}", e)))
}
