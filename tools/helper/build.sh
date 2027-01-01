#!/bin/bash
# Makes BBR-Monitor-Helper.exe from Helper.cs (needs mono-mcs and the WinForms, Web.Extensions and Management libraries)
cd "$(dirname "$0")" && mcs -nologo -optimize+ -target:winexe -platform:anycpu -win32icon:../../build/icon.ico -out:BBR-Monitor-Helper.exe \
  -r:System.Windows.Forms,System.Drawing,System.Web.Extensions,System.Management,System.Core Helper.cs && ls -l BBR-Monitor-Helper.exe
