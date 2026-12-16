import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from tts_doubao_engine import lint_script_before_tts, lint_script_listenability


class TestTtsListenabilityLint(unittest.TestCase):
    def test_blocks_013ev_telegraph_and_bare_date_and_pct_bomb(self):
        bad_specs = [
            {
                "shot_id": "S01",
                "display_text": "2026 年 12 月 19 日。大疆又要全线涨价。这离它上一次涨价。Pocket 4P 涨到 4,099 元。才过去不到三周。同时谷歌提前端出。安卓 18 首个测试版。电子产品为什么集体。一边涨价一边死抠内存？",
                "cleaned_tts": "2026 年 12 月 19 日。大疆又要全线涨价。这离它上一次涨价。Pocket 4P 涨到 4,099 元。才过去不到三周。同时谷歌提前端出。安卓 18 首个测试版。电子产品为什么集体。一边涨价一边死抠内存？",
            },
            {
                "shot_id": "S03",
                "display_text": "通用型内存环比暴涨 93% 到 98%。第二季度接着涨 58% 到 63%。闪存每季都在 55% 到 60% 之间。累计涨幅已经超过 300%。",
                "cleaned_tts": "通用型内存环比暴涨 93% 到 98%。第二季度接着涨 58% 到 63%。闪存每季都在 55% 到 60% 之间。累计涨幅已经超过 300%。",
            },
            {
                "shot_id": "S07",
                "display_text": "真正的隐形暗账是。很多机器卖得更贵了。总裁卢伟冰甚至把今年叫做。数十年未有之大变局。非常坦诚地讲。讲道理。大家不用觉得有多深奥。给大家一点体感。",
                "cleaned_tts": "真正的隐形暗账是。很多机器卖得更贵了。总裁卢伟冰甚至把今年叫做。数十年未有之大变局。非常坦诚地讲。讲道理。大家不用觉得有多深奥。给大家一点体感。",
            },
            {
                "shot_id": "S14",
                "display_text": "2026 年 Research Square 指出产能周期长。2024 年国际生产研究杂志指出存在牛鞭效应。看懂 BOM 账单很重要。",
                "cleaned_tts": "2026 年 Research Square 指出产能周期长。2024 年国际生产研究杂志指出存在牛鞭效应。看懂 BOM 账单很重要。",
            },
        ]
        res = lint_script_listenability(bad_specs)
        joined = "\n".join(res["errors"])
        self.assertIn("LS02_MIDCLAUSE_PERIOD", joined)
        self.assertIn("LS03_PCT_PER_SEGMENT", joined)
        self.assertIn("LS04_PERSONA_TEMPLATE", joined)
        self.assertIn("LS05_CITATION_PREAMBLE", joined)
        self.assertIn("LS07_BARE_DATE_OPENING", joined)
        self.assertTrue(any("LS01_COMMA_RATIO" in w for w in res["warnings"]))
        self.assertTrue(any("LS06_SPOKEN_ACRONYM" in w for w in res["warnings"]))

    def test_passes_natural_rewritten_script(self):
        good_specs = [
            {
                "shot_id": "S01",
                "display_text": "就在下周，12 月 19 号，大疆又要全线涨价了。离它上回把 Pocket 4P 涨到 4,099 元，才刚过去不到三周。更反常的是谷歌，居然破例提前端出了安卓 18 测试版，专门抢救 4GB 和 6GB 的小内存手机。年底的消费电子到底怎么了，为什么一边集体涨价，一边死抠内存？",
                "cleaned_tts": "就在下周，12 月 19 号，大疆又要全线涨价了。离它上回把 Pocket 4P 涨到 4,099 元，才刚过去不到三周。更反常的是谷歌，居然破例提前端出了安卓 18 测试版，专门抢救 4GB 和 6GB 的小内存手机。年底的消费电子到底怎么了，为什么一边集体涨价，一边死抠内存？",
            },
            {
                "shot_id": "S08",
                "display_text": "你看小米三季报那几行数字，特别扎眼。为了保利润，小米主动砍掉大批低端机，把手机均价一举拉高四百多块，冲上 1,486 元的历史新高。听起来像高端化大胜仗对吧？结果一看毛利率，反倒从 11.1% 跌到了 9.2%！为什么？因为每卖一台手机，硬件成本就从 944 块暴涨到了 1,348 块。辛辛苦苦涨上来的四百块钱，一分没留住，全给上游芯片厂交了过路费。",
                "cleaned_tts": "你看小米三季报那几行数字，特别扎眼。为了保利润，小米主动砍掉大批低端机，把手机均价一举拉高四百多块，冲上 1,486 元的历史新高。听起来像高端化大胜仗对吧？结果一看毛利率，反倒从 11.1% 跌到了 9.2%！为什么？因为每卖一台手机，硬件成本就从 944 块暴涨到了 1,348 块。辛辛苦苦涨上来的四百块钱，一分没留住，全给上游芯片厂交了过路费。",
            },
        ]
        errs = lint_script_before_tts(good_specs, profile="investigation")
        self.assertEqual(errs, [])
        res = lint_script_listenability(good_specs)
        self.assertEqual(res["errors"], [])
        self.assertGreaterEqual(res["metrics"]["commaRatio"], 0.55)


if __name__ == "__main__":
    unittest.main()
