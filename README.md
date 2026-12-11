# PORTFOLIO LINE

宇宙を走る電車の車内を舞台にした、山本修大の 3D ポートフォリオサイトです。ドアを開けると研究（RESEARCH）・作品（PROJECTS）・活動（ACTIVITIES）の駅に停まり、それぞれのページが表示されます。

**公開ページ: https://mimish0778.github.io/**

![電車の車内。ドアの上に路線図とゲームのスクリーンがある](docs/images/screenshot-train.webp)

![PROJECTS 駅のページ。作品が一覧で並ぶ](docs/images/screenshot-projects.webp)

## 特徴

- **3D の車内**：車内、座席、ドア、つり革、駅のホームを、外部の 3D モデルを使わずに基本図形の組み合わせで作っています。窓の外の星空はシェーダーで描いています。
- **駅を巡る操作**：ドアをクリックすると電車が減速して次の駅に停まり、ドアが開いてページが表示されます。
- **2つのスクリーン**：左は路線図で、次に停まる駅を選べます。右では自作ゲーム [SPACE-JUMP](https://github.com/mimish0778/space-jump) を遊べます。
- **音**：BGM はループ再生し、効果音は Web Audio API でその場で合成しています。音はオフにもできます。
- **日本語・英語**：画面左下のボタンで、ページを再読み込みせずに切り替えられます。
- **アクセシビリティ**：キーボード操作と、OS の「動きを減らす」設定に対応しています。

## 操作方法

| 操作 | 内容 |
| --- | --- |
| ドアをクリック | 次の駅に停車し、ページを開く |
| 左のスクリーンをクリック | 路線図を開き、次に停まる駅を選ぶ |
| 右のスクリーンをクリック | SPACE-JUMP を遊ぶ |
| `M` キー / MENU ボタン | メニューを開く（自己紹介、連絡先などもここから） |
| 上下キー、`Enter` | メニューの項目を選ぶ |
| `Esc` キー | ページ・メニューを閉じる、スクリーンから離れる |

## 使用技術

- [Three.js](https://threejs.org/)：3D 描画
- [Vite](https://vite.dev/)：開発サーバーとビルド
- Web Audio API：効果音の合成
- HTML / CSS / JavaScript（フレームワークなし）
- GitHub Pages / GitHub Actions：公開

## ローカルで動かす

Node.js 20.19 以上（または 22.12 以上）が必要です。

```sh
git clone https://github.com/mimish0778/mimish0778.github.io.git
cd mimish0778.github.io
npm install
npm run dev
```

ブラウザで http://localhost:5173/ を開きます。

本番用のファイルを作って確認する場合は、次のコマンドを使います。

```sh
npm run build     # dist/ に出力
npm run preview   # http://localhost:4173/ で dist/ を表示
```

## ディレクトリ構成

```
.
├── index.html
├── public/
│   ├── audio/          BGM
│   └── projects/       作品のスクリーンショット
├── src/
│   ├── data/
│   │   ├── ja.json     画面に出る文章（日本語）
│   │   └── en.json     画面に出る文章（英語）
│   ├── main.js         走行・停車・ドア開閉の状態管理、メニュー、言語切り替え
│   ├── train.js        車内・駅・窓の外の 3D シーン
│   ├── textures.js     スクリーンと駅名標の描画（Canvas）
│   ├── content.js      各ページの HTML の生成
│   ├── audio.js        BGM の再生と効果音の合成
│   ├── quad.js         ゲーム画面をスクリーンの形に合わせる変形の計算
│   └── style.css
└── .github/workflows/deploy.yml
```

## 内容の更新

画面に出る文章は、すべて `src/data/ja.json` と `src/data/en.json` にあります。内容を変えるときは、この2つのファイルを同じように編集します。

作品の画像は `public/projects/` に置きます。

- 通常は、作品の `id` と同じ名前の 16:9 の画像（例：`after-flow.webp`）を置くと表示されます。画像がないあいだは、自動で作られたカードが表示されます。
- スマートフォンの縦長の画面は、作品のデータに `"shots"`（ファイル名の配列）と `"shotLayout": "phones"` を書くと、横に並べて表示されます。

## デプロイ

`main` ブランチに push すると、GitHub Actions（`.github/workflows/deploy.yml`）がビルドして GitHub Pages に公開します。リポジトリの Settings > Pages で、Source を「GitHub Actions」にしておく必要があります。

## クレジット

- BGM「Light Beneath the Surface」：Google Gemini で生成
- フォント：[Saira](https://fonts.google.com/specimen/Saira)、[Saira Condensed](https://fonts.google.com/specimen/Saira+Condensed)、[Zen Kaku Gothic New](https://fonts.google.com/specimen/Zen+Kaku+Gothic+New)（SIL Open Font License 1.1、Google Fonts から読み込み）
- [Three.js](https://github.com/mrdoob/three.js)（MIT License）

## ライセンス

ソースコードは [MIT License](LICENSE) です。BGM（`public/audio/`）、画像（`public/projects/`、`docs/images/`、`public/favicon.svg`）、`src/data/` の文章（自己紹介・研究・作品・活動の内容）は対象外で、無断での再利用はできません。
