// Generated from jp-business-rewrite/full_output/jp_business_rewrite_v1_full_10000.jsonl — do not edit by hand.
export default {
  "note": "Verbatim rows from the production file jp_business_rewrite_v1_full_10000.jsonl (10,000 rows, validated 2026-12-01). Selected per listing.md sample spread (5 scenes/domains, all 4 registers, difficulty 3 included).",
  "rows": [
    {
      "id": "jprewrite-003636",
      "scene": "scheduling",
      "domain": "it_services",
      "source_text": "急ぎで、来週の火曜日の訪問の日程、空いてる時間教えて。",
      "target_register": "teineigo",
      "rewritten_text": "お急ぎの件でございますが、来週の火曜日に訪問させていただくため、お時間をご確認いただき、可能な時間をご教示いただけますでしょうか。",
      "change_points": [
        {
          "from": "急ぎで",
          "to": "お急ぎの件でございますが",
          "type": "hyougen"
        },
        {
          "from": "空いてる時間",
          "to": "お時間をご確認いただき、可能な時間を",
          "type": "hyougen"
        },
        {
          "from": "教えて",
          "to": "ご教示いただけますでしょうか",
          "type": "kenjougo"
        }
      ],
      "ng_rewrite": "至急お願いしますが、来週の火曜日は、何かご都合がよろしいお時間をご確認いただけますでしょうか？ご多忙の中申し訳ございませんが、お時間を頂戴いたします。",
      "ng_reason": "追加の「ご多忙の中申し訳ございませんが」や「お時間を頂戴いたします」が原文にない情報であり、過剰敬語を用いているため。",
      "difficulty": 3,
      "char_count_rewritten": 65
    },
    {
      "id": "jprewrite-001686",
      "scene": "confirmation",
      "domain": "finance",
      "source_text": "この案件の金額、結構高いよ。もう一度確認して。",
      "target_register": "sonkeigo_heavy",
      "rewritten_text": "この案件の金額が結構高くなっておりまして、再度ご確認いただけますでしょうか。",
      "change_points": [
        {
          "from": "高いよ",
          "to": "高くなっておりまして",
          "type": "sonkeigo"
        },
        {
          "from": "確認して",
          "to": "ご確認いただけますでしょうか",
          "type": "sonkeigo"
        }
      ],
      "ng_rewrite": "この案件の金額が結構高くなっておりましたが、再々度ご確認いただくことができますでしょうか。",
      "ng_reason": "二重敬語、不要な敬語使用",
      "difficulty": 1,
      "char_count_rewritten": 38
    },
    {
      "id": "jprewrite-004420",
      "scene": "apology",
      "domain": "logistics",
      "source_text": "昨日の納品、遅れちゃったね。再確認してからまた送る",
      "target_register": "kenjougo_heavy",
      "rewritten_text": "昨日の納品につきまして、遅れてしまいましたことにつきまして、改めて精査いたしましてお送りさせていただきます。",
      "change_points": [
        {
          "from": "遅れちゃった",
          "to": "遅れてしまいました",
          "type": "kenjougo"
        },
        {
          "from": "再確認して",
          "to": "改めて精査いたしまして",
          "type": "kenjougo"
        }
      ],
      "ng_rewrite": null,
      "ng_reason": null,
      "difficulty": 3,
      "char_count_rewritten": 54
    },
    {
      "id": "jprewrite-007225",
      "scene": "request",
      "domain": "real_estate",
      "source_text": "不動産の契約書、早く提出してくれ",
      "target_register": "business_standard",
      "rewritten_text": "不動産の契約書につきまして、ご都合がよろしい折にご提出いただけますと幸いです。",
      "change_points": [
        {
          "from": "早く提出してくれ",
          "to": "ご提出いただけますと幸いです",
          "type": "kenjougo"
        },
        {
          "from": "提出してくれ",
          "to": "ご提出いただけますと",
          "type": "sonkeigo"
        },
        {
          "from": "くれ",
          "to": "いただけますと",
          "type": "teineigo"
        }
      ],
      "ng_rewrite": null,
      "ng_reason": null,
      "difficulty": 2,
      "char_count_rewritten": 39
    },
    {
      "id": "jprewrite-000912",
      "scene": "report",
      "domain": "finance",
      "source_text": "今日の数字、間違えて計算したわ。",
      "target_register": "kenjougo_heavy",
      "rewritten_text": "本日の数字につきまして、私の計算が誤っておりますので、ご確認いただければと思います。",
      "change_points": [
        {
          "from": "間違えて計算した",
          "to": "誤っております",
          "type": "kenjougo"
        },
        {
          "from": "わ",
          "to": "と思います",
          "type": "teineigo"
        }
      ],
      "ng_rewrite": null,
      "ng_reason": null,
      "difficulty": 3,
      "char_count_rewritten": 42
    }
  ]
};
