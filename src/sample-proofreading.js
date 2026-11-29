// Generated from jp-business-proofreading/full_output/jp_business_proofreading_v1_full_10000.jsonl — do not edit by hand.
export default {
  "note": "Verbatim rows from the production file jp_business_proofreading_v1_full_10000.jsonl (10,000 rows, validated 2026-11-29). Selected per listing.md sample spread (5 domains, all difficulty levels).",
  "rows": [
    {
      "id": "jpproof-000006",
      "domain": "legal",
      "source_text": "このたびは大変お忙しい中をお騒がせし申し訳ございません。アンケートへのご協力についてお願申し上げます。現在、アンケートの集計を進めてますが、追加の回答を集めることでより精度の高い分析を始めれます。よろしくお願いいたします。",
      "corrected_text": "このたびは大変お忙しい中をお騒がせし申し訳ございません。アンケートへのご協力についてお願い申し上げます。現在、アンケートの集計を進めていますが、追加の回答を集めることでより精度の高い分析を始められます。よろしくお願いいたします。",
      "error_types": [
        "missing_char",
        "inuki",
        "ranuki"
      ],
      "error_spans": [
        {
          "start": 42,
          "end": 50,
          "wrong": "お願申し上げます",
          "correct": "お願い申し上げます",
          "type": "missing_char"
        },
        {
          "start": 66,
          "end": 66,
          "wrong": "",
          "correct": "い",
          "type": "inuki"
        },
        {
          "start": 94,
          "end": 95,
          "wrong": "れ",
          "correct": "られ",
          "type": "ranuki"
        }
      ],
      "num_errors": 3,
      "difficulty": 3,
      "char_count_source": 111
    },
    {
      "id": "jpproof-000020",
      "domain": "accounting",
      "source_text": "本日の会議において、取引先の営業部長から来月10日に訪問のご連絡がありました。この件につきまして、営業部長のおっしゃられましたように、詳細を確認し次第、速やかにご報告いたします。また、費用の精算についても、領収書を確認した上で、早急に処理いたす所存でございます。異常は本日の決定事項でございます。",
      "corrected_text": "本日の会議において、取引先の営業部長から来月10日に訪問のご連絡がありました。この件につきまして、営業部長のおっしゃいましたように、詳細を確認し次第、速やかにご報告いたします。また、費用の精算についても、領収書を確認した上で、早急に処理いたす所存でございます。以上が本日の決定事項でございます。",
      "error_types": [
        "double_keigo",
        "homophone",
        "particle"
      ],
      "error_spans": [
        {
          "start": 54,
          "end": 63,
          "wrong": "おっしゃられました",
          "correct": "おっしゃいました",
          "type": "double_keigo"
        },
        {
          "start": 131,
          "end": 133,
          "wrong": "異常",
          "correct": "以上",
          "type": "homophone"
        },
        {
          "start": 133,
          "end": 134,
          "wrong": "は",
          "correct": "が",
          "type": "particle"
        }
      ],
      "num_errors": 3,
      "difficulty": 3,
      "char_count_source": 148
    },
    {
      "id": "jpproof-000011",
      "domain": "marketing",
      "source_text": "先般のセキュリティに関する問題につきまして、心よりお詫び申し上げます。お客様にご不便をおかけし、誠に申し訳ございませんでした。お客様のご信頼回復に向けて、全社員を対照としたセキュリティ研修を来月実施することといたしました。承知いたしました通り、ご案内申し上げます。",
      "corrected_text": "先般のセキュリティに関する問題につきまして、心よりお詫び申し上げます。お客様にご不便をおかけし、誠に申し訳ございませんでした。お客様のご信頼回復に向けて、全社員を対象としたセキュリティ研修を来月実施することといたしました。承知いたしました通り、ご案内申し上げます。",
      "error_types": [
        "homophone"
      ],
      "error_spans": [
        {
          "start": 81,
          "end": 83,
          "wrong": "対照",
          "correct": "対象",
          "type": "homophone"
        }
      ],
      "num_errors": 1,
      "difficulty": 1,
      "char_count_source": 132
    },
    {
      "id": "jpproof-000094",
      "domain": "engineering",
      "source_text": "お疲れさまです。この度は研修の日程についてご確認をお願いいたします。下記に詳細を拝見してくださいませ。また、会議の日程につきましては調整させていただきますので、ご指示をお待ちしております。",
      "corrected_text": "お疲れさまです。この度は研修の日程についてご確認をお願いいたします。下記に詳細をご覧くださいませ。また、会議の日程につきましては調整させていただきますので、ご指示をお待ちしております。",
      "error_types": [
        "keigo_misuse"
      ],
      "error_spans": [
        {
          "start": 40,
          "end": 48,
          "wrong": "拝見してください",
          "correct": "ご覧ください",
          "type": "keigo_misuse"
        }
      ],
      "num_errors": 1,
      "difficulty": 1,
      "char_count_source": 94
    },
    {
      "id": "jpproof-000024",
      "domain": "general_affairs",
      "source_text": "監査対応のための資料を整えておりますが、現在、関係者の方々のご協力をいただきながら確認してるところです。ご不明な点がありましたら、何なりとお申し付け下さい、",
      "corrected_text": "監査対応のための資料を整えておりますが、現在、関係者の方々のご協力をいただきながら確認しているところです。ご不明な点がありましたら、何なりとお申し付けください。",
      "error_types": [
        "inuki",
        "okurigana",
        "punctuation"
      ],
      "error_spans": [
        {
          "start": 45,
          "end": 46,
          "wrong": "る",
          "correct": "いる",
          "type": "inuki"
        },
        {
          "start": 74,
          "end": 77,
          "wrong": "下さい",
          "correct": "ください",
          "type": "okurigana"
        },
        {
          "start": 77,
          "end": 78,
          "wrong": "、",
          "correct": "。",
          "type": "punctuation"
        }
      ],
      "num_errors": 3,
      "difficulty": 3,
      "char_count_source": 78
    }
  ]
};
