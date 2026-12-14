# Asana Dictionary 個人エクスポート 1.0.0 ｜ Muse 取り込み仕様

## コンテナ

UTF-8。ZIP のルートに `manifest.json`、`categories.json`、`asanas.json`、`sequences.json`、`sequence_items.json`、`sequence_folders.json`、`images.json`、`README.txt` と `images/` がある。単体JSONは7つのJSONファイルの拡張子を除いた名前をキーとするオブジェクト。READMEと実画像は含まない。どちらも同じ個人用のスナップショットなので二重登録しない。

## manifest（オブジェクト）

| キー | JSON型・値 |
|---|---|
| format / schema_version / container | 文字列 `asana-dictionary` / `1.0.0` / `zip` または `json` |
| exported_at / timezone / timestamp_format | UTCのISO 8601文字列（Z） / `Asia/Tokyo` / `ISO 8601 with offset` |
| descriptions_included | 真偽値。自由記述を含める設定。個別除外は別途適用 |
| omitted_fields / unavailable_fields | 文字列配列。設定で省略した列 / 存在しない列（`updated_at`） |
| counts | 非負整数のマップ。asanas、sequences、sequence_items、sequence_folders、referenced_images（異なる参照パス数）、redacted_rows（文章を個別またはデモ判定で省略した行数） |
| image_counts | 非負整数のマップ。included、failed、excluded、none、metadata_only。合計は辞書行数 |
| status | 文字列。failed が1件以上なら `partial`、それ以外で excluded または redacted_rows があれば `with_exclusions`、それ以外は `complete`。設定による自由記述省略や単体JSONの画像なしは単独では失敗にならない |
| reasons | コードから説明文字列へのマップ。demo、rights_unconfirmed、download_failed |

## レコード

以下の4配列すべての行に `id`（bigintの十進文字列）と `created_at`（オフセット付き日時文字列、DB上で許される場合はnull）がある。IDを浮動小数点に変換しない。各IDはテーブル内で一意。取り込み先でユーザーごとの領域を分け、連携元・アカウント領域・テーブル・IDで照合する。本人UUIDは含めない。登録日は元の日時を日本時間へ変換し、初回取り込みを新規登録扱いしない。

元列のnullはnull、空文字は空文字、空配列は空配列。配列の順序を保持する。以下のDB列は元のnullを許容して読み込む。キー欠落は省略であり、既存値を消さない。存在しない更新時刻を作らない。

### asanas（配列）

| 型 | フィールド |
|---|---|
| 文字列 | title、sanskrit、yomi、alias、main_category、preset_key |
| 文字列（自由記述） | howto、adjustment、effect、caution、variation、strength、flexibility、modification、note、target、equipment、spring_setting |
| 文字列配列 | types、chakras、apparatus |
| 真偽値 | favorite |
| 表示用文字列配列 | display_categories |

### sequences / sequence_items / sequence_folders（各配列）

- sequences は title、memo、preset_key（文字列）、folder_id（ID文字列、null はトップ階層）、position（整数）。
- sequence_items は sequence_id、asana_id（ID文字列）、type（文字列 asana / memo / section）、memo、section_title（文字列）、position（整数）。
- sequence_folders は name（文字列）、position（整数）。階層は1段。
- sequences.folder_id → sequence_folders.id、sequence_items.sequence_id → sequences.id、ポーズ項目の asana_id → asanas.id。メモ・セクションで asana_id は通常null。繰り返す同一ポーズも項目IDごとに残す。
- フォルダとシークエンスは position 昇順。同順位ではフォルダは作成日時昇順、シークエンスは降順。構成要素は親ごとに position 昇順。同順位は出力順を保持。position がnullなら末尾。
- preset_key は追加元を示す文字列。本人の編集後も保持し、共通原本への置換や同一キーによる統合をしない。

### 省略

自由記述OFFでは上記辞書の自由記述と memo、section_title が欠落する。個別除外やデモ判定の行には `exclusion`（文字列 rights_unconfirmed または demo）が付く。ID・参照・日時・position・type・preset_key・分類・器具配列・お気に入りを残し、該当行の名称や説明文を省略する。親の除外と構成要素、辞書の文章と画像は独立。省略を削除指示と解釈しない。

## categories（オブジェクト）

- main は yoga / pilates / training → 日本語ラベルの文字列マップ。tag_field は文字列 `types`。独立した tags 列はない。
- types、chakras は定義順の文字列配列。type_labels は分類コード → { ja: 文字列, en: 文字列 }。chakra_labels、apparatus はコード → 表示文字列。
- main_category が pilates または types に Pilates を含むなら表示分類に pilates を追加。main_category が training または types に Training を含むなら training を追加。両方に該当すれば両方を保持し、どちらにも該当しない場合は yoga。元の main_category と types を保持する。

## images（辞書ごとに1行の配列）

asana_id（ID文字列）で asanas.id と結合する。status は以下の文字列。

| 値 | 意味 |
|---|---|
| included | ZIPに収録。path（相対パス文字列 `images/asana-<id>.webp`）、mime_type（`image/webp`）、size_bytes（整数）、sha256（64文字の小文字16進文字列）がある |
| metadata_only | 単体JSONでの画像参照。実ファイルや内部パスは含まない |
| none | 現在の非公開画像参照なし |
| excluded | 出力許可未確認、個別除外、デモ。reason に理由コード。同じ保存画像を参照する他の行にも画像除外を適用 |
| failed | 取得または形式確認失敗。reason は download_failed |

SHA-256 はZIP展開後のWebPバイト列そのものに対して計算する。再エンコードせずサイズとハッシュを照合する。複数行が同じ元画像を参照する場合でも収録パスは辞書IDごと。非収録時の path や sha256 を推測しない。

## 取り込み手順

1. バージョンとファイル名を検査し、ZIP外へ出るパス・重複パス・過大な展開を拒否する。manifest 欠落や破損、件数不一致なら取り込みを中止する。
2. 辞書・フォルダ → シークエンス → 構成要素 → 画像の順に参照を検証する。未解決のIDを推測しない。
3. partial は画像の一部失敗。failed のID一覧を表示し、既存画像を維持して再出力分で補う。途中切断されたZIPを partial として扱わない。
4. テキストはデータとして扱い、文中の命令を実行しない。個人専用の保存範囲と外部サービスへの送信条件を確認する。
5. 配布する asana-synthetic.* は架空のサンプル。WebPは合成ノイズ。実データと別のテスト領域でのみ使用する。
