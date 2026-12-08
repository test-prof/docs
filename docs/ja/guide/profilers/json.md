# JSON レポート

TestProf は、人間が読むための標準出力の代わりに (または併せて)、機械可読な JSON レポートを出力できます。CI での分析、エディタや IDE との連携など、構造化されたプロファイリングデータを必要とする自動化ツールで役立ちます。

## フォーマット

JSON レポートは、いずれも次の構造を持つ単一のドキュメントです。

```json
{
  "profiler": "event_prof",
  "schema_version": 1,
  "test_prof_version": "1.6.4",
  "data": {}
}
```

- `profiler` — プロファイラの名前 (例: `"factory_prof"`、`"event_prof"`、`"rspec_dissect"`、`"tag_prof"`、`"factory_doctor"`、`"memory_prof"`、`"tps_prof"`)。
- `schema_version` — フォーマットのバージョン (データのバージョンではありません)。
- `test_prof_version` — レポートを生成した TestProf gem のバージョン。
- `data` — プロファイラ固有のペイロード。数値はすべて生の数値 (浮動小数点数の秒、整数の回数、バイト数) で、整形済みの文字列になることはありません。

## 有効にする

環境変数 `TEST_PROF_FORMAT=json` を設定すると、**すべての** プロファイラが JSON 出力に切り替わります。

```sh
TEST_PROF_FORMAT=json FPROF=1 EVENT_PROF=sql.active_record rspec ...
```

プロファイラごとの既存のフォーマット変数も引き続き使用でき、そのプロファイラの設定を上書きします。

| プロファイラ | 上書き用の変数 | 値 |
|----------|-------------------|--------|
| FactoryProf | `FPROF` | `json`、`flamegraph`、`nate_heckler` |
| EventProf | `EVENT_PROF_FORMAT` | `json` |
| TagProf | `TAG_PROF_FORMAT` | `json`、`html` |
| TPSProf | `TPS_PROF_FORMAT` | `json` |

RSpecDissect、FactoryDoctor、MemoryProf は、グローバルの `TEST_PROF_FORMAT=json` でのみ切り替えられます。

## レポートファイル

JSON レポートは決まったパスに書き出されます (ファイル名にタイムスタンプは付きません)。書き出しのたびに、利用側が grep で検索できる定型のログ行が出力されます。

```sh
[TEST PROF INFO] Report written: profiler=event_prof path=tmp/test_prof/event-prof.json
```

| プロファイラ | ファイル |
|----------|------|
| FactoryProf | `tmp/test_prof/test-prof.result.json` |
| EventProf | `tmp/test_prof/event-prof.json` |
| RSpecDissect | `tmp/test_prof/rspec-dissect.json` |
| TagProf | `tmp/test_prof/tag-prof.json` |
| FactoryDoctor | `tmp/test_prof/factory-doctor.json` |
| MemoryProf | `tmp/test_prof/memory-prof.json` |
| TPSProf | `tmp/test_prof/tps-prof.json` |

出力先のディレクトリは、環境変数 `TEST_PROF_OUTPUT_DIR` で変更できます (たとえば、CI の成果物ディレクトリにレポートを直接書き出す場合)。

```sh
TEST_PROF_FORMAT=json TEST_PROF_OUTPUT_DIR=tmp/artifacts rspec ...
```
