#!/bin/zsh -f
# Finder may start the script in the user's home directory.
root=${0:A:h}

for file in index.html assets/{app,corpus,guide,semantic,search,outline}.js \
            assets/model/{encoder,question}.js assets/style.css assets/pages/L1_1.webp; do
  if [[ ! -s "$root/$file" ]]; then
    print -u2 "缺少 $file，请将 ADN 文件夹完整解压后重试。"
    exit 1
  fi
done

if ! /usr/bin/open "$root/index.html"; then
  print -u2 "无法自动打开页面，请用 Safari 或 Chrome 打开 $root/index.html。"
  exit 1
fi
