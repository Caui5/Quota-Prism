// The macOS vector icon is the single source for PNG, ICNS and ICO.
require('node:child_process').execFileSync('python3',[require('node:path').join(__dirname,'../native/icon.py')],{stdio:'inherit'});
