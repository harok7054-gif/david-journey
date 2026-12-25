param([switch]$NoBrowser, [int]$Port = 8766)
$ErrorActionPreference = 'Stop'
$gameRoot = [IO.Path]::GetFullPath($PSScriptRoot)
$gameUrl = "http://127.0.0.1:$Port/"
# Serve only bundled game assets on loopback. Use TcpListener without HTTP.sys URL reservations.
$server = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $Port)
try {
    $server.Start()
} catch {
    try {
        $localCopy = Invoke-WebRequest -Uri ($gameUrl + 'game-id.txt') -TimeoutSec 2 -UseBasicParsing
        $sameGame = $localCopy.Content.ToString().Trim() -eq 'segyero-david-journey-3.6'
    } catch { $sameGame = $false }
    if ($sameGame -and !$NoBrowser) { Start-Process $gameUrl; exit 0 }
    Write-Host "The port $Port is in use. Close the earlier game server, or run serve.ps1 -Port 8767."
    exit 1
}
$types = @{'.html'='text/html; charset=utf-8';'.js'='text/javascript; charset=utf-8';'.mjs'='text/javascript; charset=utf-8';'.css'='text/css; charset=utf-8';'.txt'='text/plain; charset=utf-8';'.png'='image/png';'.wasm'='application/wasm';'.onnx'='application/octet-stream'}
$types['.ogg'] = 'audio/ogg'
$types['.md'] = 'text/plain; charset=utf-8'
$top = @('index.html','style.css','app.js','pose.js','camera.js','tracking.js','pose-worker.js','pose-size.js','engine.js','scene.js','cinema.js','drama.js','character.js','game-id.txt','settings.js','music.js','docs/operator.md')
Write-Host "David's Journey is running at $gameUrl"
Write-Host "Keep this window open during play. Press Ctrl+C to stop."
if (!$NoBrowser) { Start-Process $gameUrl }
try {
    while ($true) {
        if (!$server.Pending()) { Start-Sleep -Milliseconds 12; continue }
        $client = $server.AcceptTcpClient()
        try {
            $client.ReceiveTimeout = 2500
            $stream = $client.GetStream()
            $reader = [IO.StreamReader]::new($stream,[Text.Encoding]::ASCII,$false,4096,$true)
            $request = $reader.ReadLine()
            if (!$request) { continue }
            $parts = $request.Split(' ')
            do { $headerLine=$reader.ReadLine() } while ($headerLine)
            $status = '404 Not Found'; $body = $null; $mime = 'text/plain'; $size = 0
            if ($parts.Length -ge 2 -and @('GET','HEAD') -contains $parts[0]) {
                $relative = [Uri]::UnescapeDataString($parts[1].Split('?')[0]).TrimStart('/')
                if (!$relative) { $relative = 'index.html' }
                $allowed = $top -contains $relative -or $relative -match '^(assets|vendor)/[a-zA-Z0-9_.-]+$'
                if ($allowed) {
                    $target = [IO.Path]::GetFullPath([IO.Path]::Combine($gameRoot,$relative))
                    if ($target.StartsWith($gameRoot + [IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase) -and [IO.File]::Exists($target)) {
                        $body = [IO.File]::OpenRead($target); $size = $body.Length; $status = '200 OK'
                        $mime = $types[[IO.Path]::GetExtension($target)]
                    }
                }
            }
            $lines = @("HTTP/1.1 $status","Content-Type: $mime","Content-Length: $size",'Cache-Control: no-cache','Cross-Origin-Opener-Policy: same-origin','Cross-Origin-Embedder-Policy: require-corp','X-Content-Type-Options: nosniff','Connection: close','','')
            $bytes = [Text.Encoding]::ASCII.GetBytes([string]::Join("`r`n",$lines))
            $stream.Write($bytes,0,$bytes.Length)
            if ($body -and $parts[0] -eq 'GET') { $body.CopyTo($stream) }
        } catch [IO.IOException] { } catch [Net.Sockets.SocketException] { }
        finally { if ($body) { $body.Dispose(); $body = $null }; $client.Dispose() }
    }
} finally { $server.Stop() }

