# ติดตั้งทางลัด "Order Translator" บนเดสก์ท็อป — เรียกจาก ติดตั้งทางลัด.bat
# ทางลัดจะเรียกไฟล์นี้อีกครั้งด้วย -Run เพื่อรัน web server ในเครื่อง แล้วเปิดโปรแกรมในหน้าต่าง Edge/Chrome
# (โปรแกรมใช้ ES Modules ซึ่งเปิดไฟล์ตรง ๆ แบบ file:// ไม่ได้ จึงต้องมี server)
param([switch]$Run, [switch]$NoBrowser, [int]$Port = 8766)

Add-Type -AssemblyName System.Windows.Forms
$dir = $PSScriptRoot.TrimEnd('\')
$name = "Order Translator"
$entry = "ordertranslate.html"

if (-not $Run) {
  $title = "ติดตั้งทางลัด - $name"
  [System.Windows.Forms.Application]::EnableVisualStyles()
  if (-not (Test-Path (Join-Path $dir $entry))) {
    [System.Windows.Forms.MessageBox]::Show("ไม่พบไฟล์ $entry ในโฟลเดอร์นี้`n$dir", $title, "OK", "Error") | Out-Null
    exit 1
  }
  $answer = [System.Windows.Forms.MessageBox]::Show("ต้องการสร้างทางลัด `"$name`" บนเดสก์ท็อปหรือไม่?", $title, "YesNo", "Question")
  if ($answer -ne "Yes") { exit 0 }
  try {
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) "$name.lnk"))
    $shortcut.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
    $shortcut.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PSCommandPath`" -Run"
    $shortcut.WorkingDirectory = $dir
    $shortcut.IconLocation = (Join-Path $dir "logo.ico") + ",0"
    $shortcut.WindowStyle = 7
    $shortcut.Description = $name
    $shortcut.Save()
    [System.Windows.Forms.MessageBox]::Show("สร้างทางลัด `"$name`" บนเดสก์ท็อปเรียบร้อยแล้ว", $title, "OK", "Information") | Out-Null
  } catch {
    [System.Windows.Forms.MessageBox]::Show("สร้างทางลัดไม่สำเร็จ`n$($_.Exception.Message)", $title, "OK", "Error") | Out-Null
    exit 1
  }
  exit 0
}

# ---------- -Run: รัน server แล้วเปิดโปรแกรม ----------
function Open-App([string]$Url) {
  if ($NoBrowser) { return }
  $browser = @(
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
  ) | Where-Object { Test-Path $_ } | Select-Object -First 1
  if ($browser) { Start-Process -FilePath $browser -ArgumentList "--app=$Url", "--start-maximized" }
  else { Start-Process $Url }
}

function Test-AppServer([int]$TestPort) {
  try {
    $request = [Net.HttpWebRequest]::Create("http://localhost:$TestPort/$entry")
    $request.Timeout = 1500
    $response = $request.GetResponse()
    $reader = New-Object IO.StreamReader($response.GetResponseStream())
    $html = $reader.ReadToEnd()
    $reader.Close(); $response.Close()
    return $html.Contains('Order Translator')
  } catch { return $false }
}

# เปิดโปรแกรมไว้แล้ว: เปิดหน้าต่างใหม่อย่างเดียว ไม่ต้องรัน server ซ้ำ
# shortcut: ใช้พอร์ตเดิมทุกครั้งเพื่อให้ข้อมูลในเบราว์เซอร์ (localStorage/IndexedDB) อยู่ที่เดิม ถ้าพอร์ตถูกโปรแกรมอื่นยึดจะย้ายพอร์ตและเห็นข้อมูลในเครื่องคนละชุด
if (Test-AppServer $Port) { Open-App "http://localhost:$Port/$entry"; return }

$listener = $null
for ($candidate = $Port; $candidate -lt ($Port + 20); $candidate++) {
  $attempt = New-Object Net.HttpListener
  $attempt.Prefixes.Add("http://localhost:$candidate/")
  try { $attempt.Start(); $listener = $attempt; $Port = $candidate; break } catch { $attempt.Close() }
}
if (-not $listener) {
  [void][System.Windows.Forms.MessageBox]::Show("เปิดโปรแกรมไม่ได้เพราะไม่มีพอร์ตว่างระหว่าง $Port ถึง $($Port + 19)", $name)
  return
}

$mime = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'; '.svg' = 'image/svg+xml'; '.png' = 'image/png'; '.ico' = 'image/x-icon'
}

Open-App "http://localhost:$Port/$entry"

while ($listener.IsListening) {
  $context = $listener.GetContext()
  $response = $context.Response
  try {
    $relative = [Uri]::UnescapeDataString($context.Request.Url.AbsolutePath).TrimStart('/')
    if (-not $relative) { $relative = $entry }
    $file = [IO.Path]::GetFullPath((Join-Path $dir $relative))
    # ห้ามอ่านไฟล์นอกโฟลเดอร์โปรแกรม
    if (-not $file.StartsWith("$dir\", [StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $file -PathType Leaf)) {
      $response.StatusCode = 404
    } else {
      $bytes = [IO.File]::ReadAllBytes($file)
      $type = $mime[[IO.Path]::GetExtension($file).ToLowerInvariant()]
      $response.ContentType = $(if ($type) { $type } else { 'application/octet-stream' })
      $response.Headers.Add('Cache-Control', 'no-cache')
      $response.ContentLength64 = $bytes.Length
      $response.OutputStream.Write($bytes, 0, $bytes.Length)
    }
  } catch {
    try { $response.StatusCode = 500 } catch { }
  } finally {
    $response.Close()
  }
}
