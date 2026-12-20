param(
    [Parameter(Mandatory = $true)][int]$ProcessId,
    [Parameter(Mandatory = $true)][string]$OutputPath
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class RpgManagerWindowCapture
{
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint flags);

    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hWnd);
}
"@

$process = Get-Process -Id $ProcessId -ErrorAction Stop
$handle = $process.MainWindowHandle
if ($handle -eq [IntPtr]::Zero) {
    throw "La fenêtre principale du contrôleur n'est pas encore disponible."
}
if ([RpgManagerWindowCapture]::IsIconic($handle)) {
    throw "La fenêtre du contrôleur est minimisée. Restaurez-la avant la capture."
}

$rect = New-Object RpgManagerWindowCapture+RECT
if (-not [RpgManagerWindowCapture]::GetWindowRect($handle, [ref]$rect)) {
    throw "Impossible de déterminer les dimensions de la fenêtre."
}
$width = $rect.Right - $rect.Left
$height = $rect.Bottom - $rect.Top
if ($width -lt 100 -or $height -lt 100 -or $width -gt 8000 -or $height -gt 8000) {
    throw "Dimensions de fenêtre invalides."
}

$bitmap = New-Object System.Drawing.Bitmap($width, $height)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
try {
    $deviceContext = $graphics.GetHdc()
    try {
        $captured = [RpgManagerWindowCapture]::PrintWindow($handle, $deviceContext, 2)
    }
    finally {
        $graphics.ReleaseHdc($deviceContext)
    }
    if (-not $captured) {
        throw "Windows n'a pas pu capturer le contenu de la fenêtre."
    }
    $bitmap.Save($OutputPath, [System.Drawing.Imaging.ImageFormat]::Png)
}
finally {
    $graphics.Dispose()
    $bitmap.Dispose()
}
