# PORTFOLIO LINE

走り続ける電車の車内をそのままホームページにした、体験型のポートフォリオサイトです。
ドアを開くたびに RESEARCH / PROJECTS / ACTIVITIES の駅に着きます。

公開先: https://mimish0778.github.io/

## 開発

```
npm install
npm run dev      # http://localhost:5173
npm run build    # dist/ に静的ファイルを出力
```

## 構成

| ファイル | 役割 |
| --- | --- |
| `src/data/ja.json` / `src/data/en.json` | 画面に出る文章のすべて（日本語・英語）。内容の更新はここだけ |
| `src/train.js` | Three.js の車内、ドア、スクリーン、窓の外、駅のホーム |
| `src/textures.js` | 左スクリーン（路線図）、右スクリーンの読み込み表示、駅名標の描画（Canvas） |
| `src/audio.js` | BGM（`public/audio/light_beneath_the_surface.mp3` をループ）と効果音（Web Audio API で合成） |
| `src/content.js` | 駅とパネルの HTML 生成 |
| `src/main.js` | 走行・停車・ドア開閉の状態管理、メニュー、言語切替、右スクリーンのゲーム表示 |
| `src/quad.js` | ゲーム画面を右スクリーンの形に合わせる変形（CSS matrix3d）の計算 |
| `src/style.css` | UI のスタイル |

## 公開（GitHub Pages）

1. GitHub に `mimish0778.github.io` リポジトリを作り、`main` ブランチに push する
2. リポジトリの Settings > Pages で Source を「GitHub Actions」にする
3. `.github/workflows/deploy.yml` がビルドして公開する

## フォント

Saira、Saira Condensed、Zen Kaku Gothic New（SIL Open Font License 1.1、Google Fonts）。

## 作品の画像

画像は `public/projects/` に置きます。画像がないあいだは、生成したカードがそのまま表示されます。

- 1枚のとき：作品の id と同じ名前（16:9、例：`after-flow.webp`）にします。
- スマホの縦画面のとき：`src/data/ja.json` と `en.json` の作品に `"shots": ["1枚目", "2枚目", "3枚目"]` と `"shotLayout": "phones"` を書くと、縦長の画像を比率そのままで横に並べ、16:9 の画像と同じくらいの高さで表示します。

| 作品 | ファイル |
| --- | --- |
| after-flow | `after-flow.webp` |
| ココリス | `cocoris-1.webp`, `cocoris-2.webp`, `cocoris-3.webp`（スマホ縦） |
| CRACK-SHOT | `crack-shot.webp` |
| Mono Rink | `monorink.webp` |
| SPACE-JUMP | `space-jump.webp` |
| たこ先生の8本足会議 | `octopus.webp` |
