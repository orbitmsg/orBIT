use napi::bindgen_prelude::*;
use serde_json::Value;
use std::collections::HashMap;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::Path;
use std::sync::OnceLock;
use std::time::{Duration, Instant};

static HTTP_CLIENT: OnceLock<reqwest::Client> = OnceLock::new();

fn get_http_client() -> Result<&'static reqwest::Client> {
    if let Some(client) = HTTP_CLIENT.get() {
        return Ok(client);
    }
    let client = reqwest::Client::builder()
        .pool_max_idle_per_host(8)
        .pool_idle_timeout(Duration::from_secs(30))
        .connect_timeout(Duration::from_secs(6))
        .build()
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to build HTTP client: {}", e)))?;
    let _ = HTTP_CLIENT.set(client);
    Ok(HTTP_CLIENT.get().unwrap())
}

pub fn shared_http_client() -> Result<&'static reqwest::Client> {
    get_http_client()
}

#[napi(object)]
pub struct RustGatewayProbeResult {
    pub url: String,
    pub ok: bool,
    pub status: u32,
    pub latency_ms: u32,
}

#[napi(object)]
pub struct RustDownloadResult {
    pub path: String,
    pub bytes: i64,
    pub status: u32,
    pub resumed: bool,
}

#[napi(object)]
pub struct RustUploadResult {
    pub status: u32,
    pub body: String,
}

#[napi]
pub async fn rust_probe_gateways(
    urls: Vec<String>,
    timeout_ms: Option<u32>,
) -> Result<Vec<RustGatewayProbeResult>> {
    let client = get_http_client()?.clone();
    let timeout = Duration::from_millis(timeout_ms.unwrap_or(3000).clamp(500, 15000) as u64);

    let mut set = tokio::task::JoinSet::new();
    for raw_url in urls {
        let trimmed = raw_url.trim().trim_end_matches('/').to_string();
        if trimmed.is_empty() {
            continue;
        }
        let client_ref = client.clone();
        set.spawn(async move {
            let health_url = format!("{}/health", trimmed);
            let start = Instant::now();
            match client_ref.get(&health_url).timeout(timeout).send().await {
                Ok(resp) => {
                    let status = resp.status().as_u16() as u32;
                    let ok = resp.status().is_success();
                    let latency_ms = start.elapsed().as_millis().min(u32::MAX as u128) as u32;
                    RustGatewayProbeResult {
                        url: trimmed,
                        ok,
                        status,
                        latency_ms,
                    }
                }
                Err(_) => RustGatewayProbeResult {
                    url: trimmed,
                    ok: false,
                    status: 0,
                    latency_ms: u32::MAX,
                },
            }
        });
    }

    let mut results = Vec::new();
    while let Some(res) = set.join_next().await {
        if let Ok(item) = res {
            results.push(item);
        }
    }

    results.sort_by(|a, b| match (a.ok, b.ok) {
        (true, false) => std::cmp::Ordering::Less,
        (false, true) => std::cmp::Ordering::Greater,
        _ => a.latency_ms.cmp(&b.latency_ms),
    });

    Ok(results)
}

#[napi]
pub async fn rust_download_file_resumable(
    url: String,
    dest_path: String,
    timeout_ms: Option<u32>,
    max_retries: Option<u32>,
) -> Result<RustDownloadResult> {
    let parsed = url::Url::parse(url.trim())
        .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid URL: {}", e)))?;
    if parsed.scheme() != "https" && parsed.scheme() != "http" {
        return Err(Error::new(Status::InvalidArg, "Unsupported URL scheme"));
    }

    let dest = Path::new(&dest_path);
    if let Some(parent) = dest.parent() {
        if !parent.as_os_str().is_empty() {
            let _ = std::fs::create_dir_all(parent);
        }
    }

    let part_path = dest.with_extension("part");
    let client = get_http_client()?.clone();
    let timeout = Duration::from_millis(timeout_ms.unwrap_or(30000).clamp(2000, 300000) as u64);
    let retries = max_retries.unwrap_or(3).clamp(1, 6);

    let mut last_err = String::from("Download failed");
    let mut was_resumed = false;

    for attempt in 0..retries {
        let existing_len = std::fs::metadata(&part_path).map(|m| m.len()).unwrap_or(0);
        let mut req = client.get(parsed.as_str()).timeout(timeout);
        if existing_len > 0 {
            req = req.header(reqwest::header::RANGE, format!("bytes={}-", existing_len));
        }

        match req.send().await {
            Ok(mut resp) => {
                let status_code = resp.status().as_u16();
                if status_code == 416 && existing_len > 0 {
                    let _ = std::fs::rename(&part_path, dest);
                    return Ok(RustDownloadResult {
                        path: dest_path,
                        bytes: existing_len as i64,
                        status: 200,
                        resumed: true,
                    });
                }
                if !resp.status().is_success() {
                    last_err = format!("HTTP {}", status_code);
                    if status_code >= 400 && status_code < 500 && status_code != 408 && status_code != 429 {
                        break;
                    }
                    continue;
                }

                let append = status_code == 206 && existing_len > 0;
                if append {
                    was_resumed = true;
                }

                let mut file = if append {
                    OpenOptions::new().create(true).append(true).open(&part_path)
                } else {
                    OpenOptions::new().create(true).write(true).truncate(true).open(&part_path)
                }
                .map_err(|e| Error::new(Status::GenericFailure, format!("Open temp file failed: {}", e)))?;

                let mut total_written: u64 = if append { existing_len } else { 0 };
                let mut stream_err = None;
                while let Some(chunk_res) = resp.chunk().await.transpose() {
                    match chunk_res {
                        Ok(chunk) => {
                            if let Err(e) = file.write_all(&chunk) {
                                stream_err = Some(format!("Write failed: {}", e));
                                break;
                            }
                            total_written += chunk.len() as u64;
                        }
                        Err(e) => {
                            stream_err = Some(format!("Stream error: {}", e));
                            break;
                        }
                    }
                }
                let _ = file.flush();
                drop(file);

                if let Some(err_msg) = stream_err {
                    last_err = err_msg;
                    if attempt + 1 < retries {
                        tokio::time::sleep(Duration::from_millis(350 * (attempt as u64 + 1))).await;
                    }
                    continue;
                }

                std::fs::rename(&part_path, dest)
                    .map_err(|e| Error::new(Status::GenericFailure, format!("Finalize download failed: {}", e)))?;

                return Ok(RustDownloadResult {
                    path: dest_path,
                    bytes: total_written as i64,
                    status: status_code as u32,
                    resumed: was_resumed,
                });
            }
            Err(e) => {
                last_err = e.to_string();
                if attempt + 1 < retries {
                    tokio::time::sleep(Duration::from_millis(350 * (attempt as u64 + 1))).await;
                }
            }
        }
    }

    Err(Error::new(Status::GenericFailure, last_err))
}

#[napi]
pub async fn rust_upload_multipart_file(
    url: String,
    file_path: String,
    fields_json: String,
    file_field_name: Option<String>,
    timeout_ms: Option<u32>,
) -> Result<RustUploadResult> {
    let parsed = url::Url::parse(url.trim())
        .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid URL: {}", e)))?;
    if parsed.scheme() != "https" && parsed.scheme() != "http" {
        return Err(Error::new(Status::InvalidArg, "Unsupported URL scheme"));
    }

    let fields: HashMap<String, Value> = serde_json::from_str(&fields_json)
        .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid fields JSON: {}", e)))?;

    let bytes = tokio::fs::read(&file_path)
        .await
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to read upload file: {}", e)))?;

    let file_name = Path::new(&file_path)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("upload.bin")
        .to_string();

    let mut form = reqwest::multipart::Form::new();
    for (k, v) in fields {
        let s = match v {
            Value::String(s) => s,
            other => other.to_string(),
        };
        form = form.text(k, s);
    }

    let part = reqwest::multipart::Part::bytes(bytes)
        .file_name(file_name)
        .mime_str("application/octet-stream")
        .map_err(|e| Error::new(Status::GenericFailure, format!("Invalid MIME: {}", e)))?;
    form = form.part(file_field_name.unwrap_or_else(|| "file".to_string()), part);

    let client = get_http_client()?.clone();
    let timeout = Duration::from_millis(timeout_ms.unwrap_or(60000).clamp(5000, 300000) as u64);

    let resp = client
        .post(parsed)
        .multipart(form)
        .timeout(timeout)
        .send()
        .await
        .map_err(|e| Error::new(Status::GenericFailure, format!("Upload request failed: {}", e)))?;

    let status = resp.status().as_u16() as u32;
    let body = resp.text().await.unwrap_or_default();

    Ok(RustUploadResult { status, body })
}
