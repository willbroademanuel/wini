# Wini helper: one long-lived process that answers JSON-line requests on stdin.
#   {"id":1,"op":"copy"}               -> presses Ctrl+C in the focused app
#   {"id":2,"op":"ocr","path":"x.png"} -> Windows built-in OCR on an image
#   {"id":3,"op":"escwatch","on":true} -> prints {"event":"esc"} whenever Esc is pressed, in any app
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Threading;
public static class WiniKeys {
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
  static readonly byte[] Mods = { 0x10, 0x11, 0x12, 0x5B, 0x5C };
  static bool AnyHeld() { foreach (var m in Mods) if ((GetAsyncKeyState(m) & 0x8000) != 0) return true; return false; }
  public static void Copy() {
    // Wait briefly for the user to let go of the hotkey's modifier keys.
    for (int i = 0; i < 25 && AnyHeld(); i++) Thread.Sleep(20);
    if (AnyHeld()) {
      keybd_event(0xE8, 0, 0, UIntPtr.Zero); keybd_event(0xE8, 0, 2, UIntPtr.Zero); // stops Alt opening menus
      foreach (var m in Mods) keybd_event(m, 0, 2, UIntPtr.Zero);
    }
    keybd_event(0x11, 0, 0, UIntPtr.Zero); keybd_event(0x43, 0, 0, UIntPtr.Zero);
    keybd_event(0x43, 0, 2, UIntPtr.Zero); keybd_event(0x11, 0, 2, UIntPtr.Zero);
  }

  // While a chat window is open, report Esc presses in any app so Wini can close the chat.
  // Only reads the key state (no hook): Esc still reaches the app the user is in.
  static volatile bool watching;
  static Thread watcher;
  public static void WatchEsc(bool on) {
    watching = on;
    if (!on || watcher != null) return;
    watcher = new Thread(() => {
      bool down = true; // ignore an Esc that is already held when watching starts
      while (true) {
        Thread.Sleep(30);
        if (!watching) { down = true; continue; }
        bool now = (GetAsyncKeyState(0x1B) & 0x8000) != 0;
        if (now && !down) { lock (Console.Out) { Console.Out.WriteLine("{\"event\":\"esc\"}"); Console.Out.Flush(); } }
        down = now;
      }
    });
    watcher.IsBackground = true;
    watcher.Start();
  }
}
"@

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  })[0]

function Wait-Op($op, [Type]$type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  $null = $task.Wait(-1)
  $task.Result
}

function Get-OcrText([string]$path) {
  $file = Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($path)) ([Windows.Storage.StorageFile])
  $stream = Wait-Op ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  try {
    $decoder = Wait-Op ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Wait-Op ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
    if ($null -eq $engine) { throw 'No Windows OCR language pack is installed.' }
    $result = Wait-Op ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    ($result.Lines | ForEach-Object { $_.Text }) -join "`n"
  } finally { $stream.Dispose() }
}

[Console]::Out.WriteLine('{"ready":true}')
[Console]::Out.Flush()

while ($null -ne ($line = [Console]::In.ReadLine())) {
  $id = $null
  try {
    $cmd = $line | ConvertFrom-Json
    $id = $cmd.id
    switch ($cmd.op) {
      'copy' { [WiniKeys]::Copy(); $out = @{ id = $id; ok = $true } }
      'ocr' { $out = @{ id = $id; ok = $true; text = (Get-OcrText $cmd.path) } }
      'escwatch' { [WiniKeys]::WatchEsc([bool]$cmd.on); $out = @{ id = $id; ok = $true } }
      default { throw "unknown op $($cmd.op)" }
    }
  } catch {
    $out = @{ id = $id; ok = $false; error = $_.Exception.Message }
  }
  $json = $out | ConvertTo-Json -Compress
  [System.Threading.Monitor]::Enter([Console]::Out)
  try { [Console]::Out.WriteLine($json); [Console]::Out.Flush() } finally { [System.Threading.Monitor]::Exit([Console]::Out) }
}
