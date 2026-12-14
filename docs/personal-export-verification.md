# 個人エクスポートの公開前検証

## ローカルでの再検証

- ローカル専用ビルド後に `node tests/personal-export.load.mjs --samples` で約4.8 MBのWebP、切断、再試行、部分失敗、JSON整合性を検証する。サンプルは .next/muse に生成される。公開ビルドへ含めない。

- `node --test tests/personal-export.test.mjs` で権限、参照、画像失敗、件数、ページ分割を確認する。
- Playwright と Chrome が利用できる環境で `node tests/personal-export.browser.mjs --build` を実行する。このテストはローカル接続用の .next を生成する。公開用には再ビルドする。
- Docker は既存の同名コンテナやボリュームがない使い捨て環境を使う。以下はローカルのテスト用DBとStorageだけを初期化する。既存データのあるプロジェクトでは実行しない。

```sh
docker compose -p crm-step1-acceptance -f supabase/rollouts/crm-step-1/acceptance.compose.yml -f supabase/rollouts/asana-image-privacy/storage.compose.yml up -d --wait
node supabase/rollouts/crm-step-1/acceptance.cjs --seed --membership-a --common-name --record-context --private-images --private-images-no-sign
node --test tests/asana-image-legacy-write-stop.test.mjs
node tests/personal-export.docker.mjs
docker compose -p crm-step1-acceptance -f supabase/rollouts/crm-step-1/acceptance.compose.yml -f supabase/rollouts/asana-image-privacy/storage.compose.yml down
```

## 本番相当環境での合格条件

1. 非公開の検証環境を用意し、認証・DB・Storageの接続先がすべて検証専用であることを確認する。本番のユーザーデータや鍵は移さない。RLS、バケット、許可操作、関数の実行時間とメモリを本番相当に合わせる。
2. 合成ユーザーAに辞書333件（うち257件にプリセットキー）、シークエンス28件、構成要素428件、フォルダ1件、別パスのWebP画像152枚を登録する。写真の総量を約4.8 MBとし、実際の転送時間も測る。別のユーザーBには判別用の文章・画像を持たせる。
3. Aの初期設定で自由記述・画像がOFFであることを確認する。未ログイン、退会申請中、別ユーザーのプレビュー転用、改ざんIDで出力できないこと、プレビュー後の文章変更・画像差し替えで再確認になることを確認する。
4. 全項目の利用権限を確認した場合に、ZIPの161エントリ（画像ディレクトリを含む）、画像152枚のサイズ・SHA-256、JSONとの本文・ID・配列・順番の一致を検証する。Bのデータ、共通原本、CRM、内部パス、認証情報が含まれないことを確認する。
5. 個別除外では文章と画像を別々に指定する。同じ画像パスを複数の辞書が参照するケースも試し、別の参照から復元できないことを確認する。画像取得エラーでは partial と失敗件数を確認する。
6. iOS Safari、Android Chrome、PCで実際に保存・展開し、途中切断、再試行、低速回線、連続操作を確認する。レスポンスが no-store であり、ログに本文やトークンが出ないことを確認する。インスタンスをまたぐリクエスト制限は別途評価する。
7. 検証結果と権限確認の運用をレビューし、公開の判断を行う。本人の実データによる確認は別途承認後に行う。

## 別途メンテナンスする既存Lintエラー（2026-12-14）

本機能の変更対象外。既存ビルドはLintを別途実行する構成。

- app/admin/page.js 35行目。管理画面の内部リンクを next/link に移行し、顧客一覧への遷移を確認する。
- app/reset-password/page.tsx 48、101行目。明示的な any 2件を適切な型へ変更し、再設定の成功・失敗を確認する。
