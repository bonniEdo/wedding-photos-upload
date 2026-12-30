#!/bin/sh
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
node backend/wedding.js || { echo '請確認上方錯誤，按 Enter 離開'; read -r answer; exit 1; }
