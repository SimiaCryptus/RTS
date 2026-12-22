# Origin Access Control for secure S3 access
resource "aws_cloudfront_origin_access_control" "website" {
  name                              = "${var.domain_name}-oac"
  description                       = "OAC for ${var.domain_name}"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# CloudFront Function for SPA routing (rewrite extensionless paths to /index.html)
resource "aws_cloudfront_function" "rewrite_index" {
  name    = "${replace(var.domain_name, ".", "-")}-rewrite-index"
  runtime = "cloudfront-js-2.0"
  comment = "Rewrite SPA and directory requests to /index.html"
  publish = true
  code    = <<-EOT
    function handler(event) {
      var request = event.request;
      var uri = request.uri;
      if (uri === '/' || uri === '') {
        request.uri = '/index.html';
        return request;
      }
      if (uri.startsWith('/assets/') || uri.startsWith('/catalog/') || uri.startsWith('/snapshots/') || uri.startsWith('/proxy/')) {
        return request;
      }
      if (uri.endsWith('/')) {
        request.uri = '/index.html';
      } else if (!uri.includes('.')) {
        request.uri = '/index.html';
      }
      return request;
    }
  EOT
}

# Adds CORS + Cross-Origin Isolation headers (COOP + COEP credentialless)
# so webR WASM and OPFS can use SharedArrayBuffer while still fetching public APIs.
resource "aws_cloudfront_function" "cors" {
  name    = "${replace(var.domain_name, ".", "-")}-cors"
  runtime = "cloudfront-js-2.0"
  comment = "Add CORS, COOP/COEP credentialless isolation, and security headers"
  publish = true
  code    = <<-EOT
    function handler(event) {
      var response = event.response;
      var headers = response.headers;
      headers['access-control-allow-origin'] = { value: '*' };
      headers['cross-origin-opener-policy'] = { value: 'same-origin' };
      headers['cross-origin-embedder-policy'] = { value: 'credentialless' };
      headers['cross-origin-resource-policy'] = { value: 'cross-origin' };
      headers['x-content-type-options'] = { value: 'nosniff' };
      headers['referrer-policy'] = { value: 'strict-origin-when-cross-origin' };
      return response;
    }
  EOT
}

# Strips /proxy/<service> prefix before forwarding to upstream public data APIs
resource "aws_cloudfront_function" "strip_proxy_prefix" {
  name    = "${replace(var.domain_name, ".", "-")}-strip-proxy-prefix"
  runtime = "cloudfront-js-2.0"
  comment = "Strip /proxy/<service> prefix for same-origin CORS-safe public data API proxying"
  publish = true
  code    = <<-EOT
    function handler(event) {
      var request = event.request;
      var uri = request.uri;
      var match = /^\/proxy\/[^/]+(\/.*)?$/.exec(uri);
      if (match) {
        request.uri = match[1] || '/';
      }
      return request;
    }
  EOT
}

locals {
  api_proxy_origins = {
    "gdelt"           = "api.gdeltproject.org"
    "polymarket"      = "gamma-api.polymarket.com"
    "polymarket-clob" = "clob.polymarket.com"
    "kalshi"          = "api.elections.kalshi.com"
    "yahoo"           = "query1.finance.yahoo.com"
    "stooq"           = "stooq.com"
    "manifold"        = "api.manifold.markets"
  }
}

# Cache policies with Brotli + Gzip compression enabled
resource "aws_cloudfront_cache_policy" "api_proxy" {
  name        = "${replace(var.domain_name, ".", "-")}-api-proxy"
  comment     = "Short-TTL query-string cache policy with Brotli + Gzip for ${var.domain_name} /proxy/*"
  min_ttl     = 0
  default_ttl = 60
  max_ttl     = 300

  parameters_in_cache_key_and_forwarded_to_origin {
    enable_accept_encoding_brotli = true
    enable_accept_encoding_gzip   = true

    cookies_config {
      cookie_behavior = "none"
    }

    headers_config {
      header_behavior = "none"
    }

    query_strings_config {
      query_string_behavior = "all"
    }
  }
}

resource "aws_cloudfront_cache_policy" "data_assets" {
  name        = "${replace(var.domain_name, ".", "-")}-data-assets"
  comment     = "Short-TTL CORS-aware cache policy with Brotli + Gzip for ${var.domain_name} /catalog/* and /snapshots/*"
  min_ttl     = 0
  default_ttl = 300
  max_ttl     = 900

  parameters_in_cache_key_and_forwarded_to_origin {
    enable_accept_encoding_brotli = true
    enable_accept_encoding_gzip   = true

    cookies_config {
      cookie_behavior = "none"
    }

    headers_config {
      header_behavior = "whitelist"
      headers {
        items = ["Origin", "Access-Control-Request-Headers", "Access-Control-Request-Method"]
      }
    }

    query_strings_config {
      query_string_behavior = "none"
    }
  }
}

resource "aws_cloudfront_cache_policy" "spa_shell" {
  name        = "${replace(var.domain_name, ".", "-")}-spa-shell"
  comment     = "Short-TTL cache policy with Brotli + Gzip for ${var.domain_name} SPA shell"
  min_ttl     = 0
  default_ttl = 60
  max_ttl     = 300

  parameters_in_cache_key_and_forwarded_to_origin {
    enable_accept_encoding_brotli = true
    enable_accept_encoding_gzip   = true

    cookies_config {
      cookie_behavior = "none"
    }

    headers_config {
      header_behavior = "none"
    }

    query_strings_config {
      query_string_behavior = "none"
    }
  }
}

resource "aws_cloudfront_distribution" "website" {
  enabled             = true
  is_ipv6_enabled     = true
  default_root_object = "index.html"
  aliases             = [var.domain_name]
  comment             = "Observatory Static PWA distribution for ${var.domain_name}"
  price_class         = "PriceClass_100"

  origin {
    domain_name              = aws_s3_bucket.website.bucket_regional_domain_name
    origin_id                = "s3-${aws_s3_bucket.website.id}"
    origin_access_control_id = aws_cloudfront_origin_access_control.website.id
  }

  dynamic "origin" {
    for_each = local.api_proxy_origins
    content {
      domain_name = origin.value
      origin_id   = "proxy-${origin.key}"
      custom_origin_config {
        http_port              = 80
        https_port             = 443
        origin_protocol_policy = "https-only"
        origin_ssl_protocols   = ["TLSv1.2"]
      }
    }
  }

  # Same-origin CORS-safe reverse proxy behaviors for public data APIs (/proxy/<service>/*)
  dynamic "ordered_cache_behavior" {
    for_each = local.api_proxy_origins
    content {
      path_pattern           = "/proxy/${ordered_cache_behavior.key}/*"
      allowed_methods        = ["GET", "HEAD", "OPTIONS"]
      cached_methods         = ["GET", "HEAD"]
      target_origin_id       = "proxy-${ordered_cache_behavior.key}"
      viewer_protocol_policy = "redirect-to-https"
      compress               = true
      cache_policy_id        = aws_cloudfront_cache_policy.api_proxy.id

      function_association {
        event_type   = "viewer-request"
        function_arn = aws_cloudfront_function.strip_proxy_prefix.arn
      }
      function_association {
        event_type   = "viewer-response"
        function_arn = aws_cloudfront_function.cors.arn
      }
    }
  }

  # Immutable hashed Vite assets (/assets/* including JS, CSS, WASM)
  ordered_cache_behavior {
    path_pattern           = "/assets/*"
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    target_origin_id       = "s3-${aws_s3_bucket.website.id}"
    viewer_protocol_policy = "redirect-to-https"
    compress               = true
    cache_policy_id        = "658327ea-f89d-4fab-a63d-7e88639e58f6" # Managed-CachingOptimized (Brotli + Gzip)

    function_association {
      event_type   = "viewer-response"
      function_arn = aws_cloudfront_function.cors.arn
    }
  }

  # Compiled semantic catalog & static fallback snapshots (short TTL + CORS headers)
  ordered_cache_behavior {
    path_pattern           = "/catalog/*"
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    target_origin_id       = "s3-${aws_s3_bucket.website.id}"
    viewer_protocol_policy = "redirect-to-https"
    compress               = true
    cache_policy_id        = aws_cloudfront_cache_policy.data_assets.id

    function_association {
      event_type   = "viewer-response"
      function_arn = aws_cloudfront_function.cors.arn
    }
  }

  ordered_cache_behavior {
    path_pattern           = "/snapshots/*"
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    target_origin_id       = "s3-${aws_s3_bucket.website.id}"
    viewer_protocol_policy = "redirect-to-https"
    compress               = true
    cache_policy_id        = aws_cloudfront_cache_policy.data_assets.id

    function_association {
      event_type   = "viewer-response"
      function_arn = aws_cloudfront_function.cors.arn
    }
  }

  # Service worker must never be cached stale
  ordered_cache_behavior {
    path_pattern           = "/sw.js"
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
    target_origin_id       = "s3-${aws_s3_bucket.website.id}"
    viewer_protocol_policy = "redirect-to-https"
    compress               = true
    cache_policy_id        = "4135ea2d-6df8-44a3-9df3-4b5a84be39ad" # Managed-CachingDisabled

    function_association {
      event_type   = "viewer-response"
      function_arn = aws_cloudfront_function.cors.arn
    }
  }

  # Default behavior for index.html, manifest.webmanifest, and SPA routes
  default_cache_behavior {
    allowed_methods            = ["GET", "HEAD", "OPTIONS"]
    cached_methods             = ["GET", "HEAD"]
    target_origin_id           = "s3-${aws_s3_bucket.website.id}"
    viewer_protocol_policy     = "redirect-to-https"
    compress                   = true
    cache_policy_id            = aws_cloudfront_cache_policy.spa_shell.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.security_headers.id

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.rewrite_index.arn
    }
    function_association {
      event_type   = "viewer-response"
      function_arn = aws_cloudfront_function.cors.arn
    }
  }

  custom_error_response {
    error_code            = 404
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 60
  }
  custom_error_response {
    error_code            = 403
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 60
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate_validation.website.certificate_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }
}
