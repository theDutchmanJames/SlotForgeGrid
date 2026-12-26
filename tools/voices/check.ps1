# check.ps1 <voice pack name> <part> <parts>: what Windows hears in every cut recording, against the 12 sentences that look most like it; writes check-<voice>-<part>.tsv
param($v, [int]$part, [int]$parts)
Add-Type -AssemblyName System.Speech
$d = $PSScriptRoot; $cult = [Globalization.CultureInfo]'en-GB'
$j = Get-Content "$d\packs\$v-check.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$bin = [IO.File]::OpenRead("$d\packs\$v.bin"); $out = New-Object Collections.Generic.List[string]
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(24000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$r = New-Object System.Speech.Recognition.SpeechRecognitionEngine($cult)
# light room noise: in perfect silence Windows mishears even clear words
Add-Type 'public static class Room { public static void Add(byte[] b) { var r = new System.Random(1); for (int i = 0; i < b.Length; i += 2) { int s = (short)(b[i] | b[i + 1] << 8) + r.Next(-57, 58); s = System.Math.Max(-32768, System.Math.Min(32767, s)); b[i] = (byte)s; b[i + 1] = (byte)(s >> 8); } } }'
$i = 0
foreach ($c in $j) { if ($i++ % $parts -ne $part) { continue }
  $k = if ($c.p) { $c.p[1] * 2 } else { 0 }; $b = New-Object byte[] ($k + $c.n * 2 + 24000)
  if ($k) { [void]$bin.Seek($c.p[0] * 2, 'Begin'); [void]$bin.Read($b, 9600, $k) }
  [void]$bin.Seek($c.at * 2, 'Begin'); [void]$bin.Read($b, 9600 + $k, $c.n * 2)
  [Room]::Add($b)
  $g = New-Object System.Speech.Recognition.GrammarBuilder((New-Object System.Speech.Recognition.Choices([string[]]$c.alt))); $g.Culture = $cult
  $r.UnloadAllGrammars(); $r.LoadGrammar((New-Object System.Speech.Recognition.Grammar($g)))
  $s = New-Object IO.MemoryStream(,$b); $r.SetInputToAudioStream($s, $fmt); $x = $r.Recognize(); $r.SetInputToNull()
  $t = if ($x) { $x.Text } else { '-' }; $q = if ($x) { [math]::Round($x.Confidence, 2) } else { 0 }
  $out.Add("$(if ($t -eq $c.alt[0]) {'ok'} else {'BAD'})`t$q`t$($c.key)`t$t") }
$out | Set-Content "$d\check-$v-$part.tsv" -Encoding UTF8
