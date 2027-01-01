#!/bin/bash
# Makes BBR-Monitor-Helper.exe from Helper.cs. Needs mono-mcs, curl and unzip.
# It's built against Microsoft's own .NET Framework 4.7.2 list of parts, because mono's has extras that Windows doesn't.
cd "$(dirname "$0")" || exit 1
V=1.0.3; R=${XDG_CACHE_HOME:-$HOME/.cache}/bbr-net472-$V
[ -d "$R/build" ] || { mkdir -p "$R" && curl -fsSL -o "$R/ref.zip" https://api.nuget.org/v3-flatcontainer/microsoft.netframework.referenceassemblies.net472/$V/microsoft.netframework.referenceassemblies.net472.$V.nupkg && unzip -q "$R/ref.zip" 'build/*' -d "$R" || exit 1; }
L="$R/build/.NETFramework/v4.7.2"
mcs -nologo -optimize+ -noconfig -nostdlib -target:winexe -platform:anycpu -win32icon:../../build/icon.ico -out:BBR-Monitor-Helper.exe \
  -r:"$L/mscorlib.dll" -r:"$L/System.dll" -r:"$L/System.Core.dll" -r:"$L/System.Windows.Forms.dll" -r:"$L/System.Drawing.dll" -r:"$L/System.Web.Extensions.dll" -r:"$L/System.Management.dll" Helper.cs && ls -l BBR-Monitor-Helper.exe
