// Generated from jp-business-email/full_output/jp_business_email_v1_full_10000.jsonl — do not edit by hand.
export default {
  "note": "Verbatim rows from the production file jp_business_email_v1_full_10000.jsonl (10,000 rows, validated 2026-11-29). Selected per listing.md section 3 spread rules.",
  "rows": [
    {
      "id": "jpmail-000003",
      "domain": "manufacturing",
      "intent": "quotation",
      "register_required": "business_standard",
      "subject": "見積のご確認について",
      "ideal_body": "株式会社△△の□□様\n\nお世話になっております。\n株式会社□□ △△部 □□と申します。\n\nこの度は長期休暇前日となりますが、貴社よりご依頼いただいた製品の見積書を作成いたしました。\n添付ファイルをご確認いただけますと幸いです。\nもし何か不明な点がありましたら、お気軽にお問い合わせください。\n\n今後ともよろしくお願い申し上げます。",
      "ng_body": "株式会社△△の□□さん\n\nこんにちは、製品の見積もりを作りました。\nファイルを添付してあるので見てください。\n返事待ってます。",
      "ng_reason": "敬語使用の誤り、挨拶・結びの欠如",
      "difficulty": 1,
      "char_count_body": 166
    },
    {
      "id": "jpmail-000101",
      "domain": "hospitality",
      "intent": "apology",
      "register_required": "sonkeigo_heavy",
      "subject": "ご迷惑をおかけしましたことにつきまして",
      "ideal_body": "株式会社△△様\n敬具\n\nいつもお世話になっております。\n株式会社△△様\n\nこの度は、当社の不手際により、お客様へご不便をおかけし申し訳ございません。\nご確認いただけますと幸いですが、当社では即座に対応を行い、再発防止に努めてまいりました。\n今後ともご指導ご鞭撻のほどお願い申し上げます。\n\nまた、具体的な対応につきましては、担当者よりご連絡させていただきますので、ご確認いただけますと幸いです。\n何卒よろしくお願い申し上げます。",
      "ng_body": "株式会社△△の皆様へ\n今回の件で大変なことをしてしまいました。\n対応しているので心配しないでください。",
      "ng_reason": "敬語の使用が不適切で、形式的要素が不足している",
      "difficulty": 2,
      "char_count_body": 214
    },
    {
      "id": "jpmail-000074",
      "domain": "it_services",
      "intent": "report",
      "register_required": "kenjougo_heavy",
      "subject": "システム開発プロジェクトの進捗状況について",
      "ideal_body": "株式会社△△ 〇〇様\n\nお世話になっております。\n株式会社□□ ITサービス部の△△と申します。\n\n現在進行中のシステム開発プロジェクトにつきまして、最新の進捗状況をご案内申し上げます。\n本日の時点で、前段階での要件定義フェーズは完了いたしました。設計フェーズへと移行いたしましたところ、お客様のご要望を十分に反映させながら進めさせていただいております。\n今後とも何卒よろしくお願い申し上げます。\n\n敬具",
      "ng_body": "株式会社△△ 〇〇様\n\nシステム開発の進捗報告です。\n現在、要件定義フェーズが終わりました。\n設計フェーズに入りました。\n引き続きよろしくお願いします。",
      "ng_reason": "敬語の使用が不適切で、丁寧さが欠けている",
      "difficulty": 2,
      "char_count_body": 202
    },
    {
      "id": "jpmail-000018",
      "domain": "retail",
      "intent": "complaint_handling",
      "register_required": "sonkeigo_heavy",
      "subject": "先日のお買い物に関するご案内",
      "ideal_body": "株式会社ABC様\n\nいつもお世話になっております。\n\n先日、弊社にてご購入いただきました商品に関しまして、お客様よりご不明な点があったとのご連絡をいただきました。\n\nお客様のご意見を重視し、早速原因調査を進めてまいりました。\n\n現状、該当する商品の品質管理において、より厳格なチェック体制を構築することをご提案申し上げます。\n\n詳細につきましては、後日改めてご報告させていただきたく存じます。\n\n何卒ご確認いただけますと幸いです。\n\n今後も引き続きご指導のほどよろしくお願い申し上げます。",
      "ng_body": "株式会社XYZ様\n\n先日、お買い物に関して問い合わせを受けました。商品の不良品についてですが、対策を考えています。\n詳細は後日説明しますので、確認してください。",
      "ng_reason": "敬語の使用が不適切で、丁寧さが欠けています。",
      "difficulty": 3,
      "char_count_body": 244
    },
    {
      "id": "jpmail-000042",
      "domain": "logistics",
      "intent": "reminder",
      "register_required": "teineigo",
      "subject": "前回のご指示に基づく発送について",
      "ideal_body": "株式会社XX様\n〇〇部 〇〇様\n\nいつもお世話になっております。\n\n前回ご指示いただきました発送の件ですが、既に準備が整い、発送手続きの最終段階となっております。現在、発送済みの確認のために、お客様より必要書類の提出をお願いしております。\n\nご多忙の中恐れ入りますが、早急なご提出いただけますようお願い申し上げます。\n何かご不明な点がございましたら、随時ご連絡いただければと思います。\n\n何卒よろしくお願いいたします。",
      "ng_body": "株式会社XXの〇〇部の〇〇です。前回の発送依頼の書類送付をまだしていませんね。早く送ってください。",
      "ng_reason": "敬語使用の欠如と、表現が簡略化・直訳的",
      "difficulty": 3,
      "char_count_body": 209
    }
  ]
};
