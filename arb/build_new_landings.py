#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Генерация посадочных страниц под офферы FCN.

Шаблон — arb/pspb-rko. Для каждого оффера подставляются: слаг, банк, ERID,
номер оффера, ставка, гео, условия, разрешённые источники, риск-формулировки.
Страница содержит: пометку «Реклама», ERID в JSON-LD и в футере, риск-дисклеймер,
форму заявки с согласием на обработку персональных данных, ссылку на трекер.
"""
import os
import re
import shutil

ROOT = os.path.dirname(os.path.abspath(__file__))
TPL = os.path.join(ROOT, "pspb-rko")

OFFERS = [
    dict(
        slug="rshb-rko", offer="521", erid="2W5zFHAXeoc",
        brand="РСХБ — расчётный счёт для бизнеса (РКО)",
        bank="РСХБ",
        title="РКО в РСХБ: бесплатное обслуживание счёта и до 1,3 % на остаток",
        h1="Расчётный счёт в РСХБ: обслуживание 0 ₽ и платежи без комиссии",
        lead="Откройте РКО в РСХБ: открытие и обслуживание счёта бесплатно, безлимитные платежи "
             "ИП и юрлицам в любые банки, до 1,3 % годовых на остаток, проверка контрагентов "
             "и поддержка 24/7. Оставьте заявку — банк рассмотрит её и свяжется с вами.",
        desc="РКО в РСХБ: открытие и обслуживание бесплатно, безлимитные платежи, до 1,3 % на остаток, "
             "поддержка 24/7. Оставьте заявку.",
        facts=[("Открытие и обслуживание", "0 ₽"), ("Платежи в любые банки", "Без комиссии и лимита"),
               ("Начисление на остаток", "До 1,3 % годовых")],
        target="Открытие РКО на тарифе с абонентской платой или без неё (также учитывается открытие счёта ИП на НПД)",
        price_rows=[("Тариф с абонентской платой", "6 768,75 ₽"), ("Тариф без абонентской платы", "4 275 ₽"),
                    ("Авансовая оплата тарифа на 3–9 месяцев", "1 781,25 ₽"),
                    ("Авансовая оплата тарифа на 9–12 месяцев", "1 425 ₽"),
                    ("Регистрация бизнеса от 12 месяцев", "1 425 ₽"),
                    ("Агропромышленный сектор", "1 068,75–1 425 ₽")],
        extra_rows=[("Почему выбирают РСХБ", "Бесплатное открытие и обслуживание, безлимитные платежи, начисление на остаток, "
                    "проверка контрагентов и операций, поддержка 24/7 без ботов"),
                   ("Как считается выплата", "Постбэк только на заявку; одобренные целевые действия загружаются после сверки один раз в месяц"),
                   ("География", "РФ, кроме Крыма и новых регионов")],
        allowed=["Контентные сайты (SEO-статьи, блоги)", "SEO", "Контекстная реклама Google Ads и Яндекс.Директ",
                 "Баннерная и гиперконтекстная реклама", "Тизерные сети", "Брокерский трафик"],
        forbidden_note="Для этого оффера запрещены посты в группах и каналах, рассылки в мессенджерах, "
                       "видео-контент (YouTube, Rutube, TikTok), мобильные приложения и push. "
                       "Мы используем только разрешённые источники.",
        risk="Банк вправе отказать в открытии счёта. За оформление заявки деньги не берутся.",
        offer_name="РСХБ — расчётный счёт",
    ),
    dict(
        slug="sovcom-rko", offer="617", erid="2W5zFK4SF8U",
        brand="Совкомбанк — расчётный счёт для бизнеса (РКО)",
        bank="Совкомбанк",
        title="РКО в Совкомбанке: обслуживание от 0 ₽ и реквизиты за 3 минуты",
        h1="Расчётный счёт в Совкомбанке: обслуживание от 0 ₽, реквизиты за 3 минуты",
        lead="Откройте РКО в Совкомбанке: тарифы от 0 ₽ в месяц, реквизиты за 3 минуты, кредиты для бизнеса "
             "до 10 млн ₽ по двум документам, 2 300 отделений, выездные менеджеры и овердрафт. "
             "Оставьте заявку — банк свяжется с вами.",
        desc="РКО в Совкомбанке: обслуживание от 0 ₽, реквизиты за 3 минуты, кредиты до 10 млн ₽, "
             "выездные менеджеры. Оставьте заявку.",
        facts=[("Обслуживание", "От 0 ₽ в месяц"), ("Реквизиты счёта", "За 3 минуты"),
               ("Кредиты бизнесу", "До 10 млн ₽ по 2 документам")],
        target="Открытый и активированный расчётный счёт (за исключением стартового тарифного плана). "
               "Счёт считается активированным, если на него поступило от 2 000 ₽",
        price_rows=[("Открытие и активация РКО, МСП", "6 750 ₽"), ("Открытие и активация РКО, ООО", "2 250 ₽")],
        extra_rows=[("Тарифные пакеты", "«Ноль на старте», «Комфорт», «Успех», «Премиум»"),
                   ("Льготы банка", "Подготовка документов для налоговой, выездные менеджеры, овердрафт, "
                    "кредиты до 10 млн ₽, 2 300 отделений"),
                   ("Как считается выплата", "Постбэк на заявку; одобрения загружаются вручную один раз в месяц"),
                   ("География", "По гео офисов и банкоматов банка")],
        allowed=["Публичные страницы, группы и сообщества в социальных сетях",
                 "Таргетированная реклама в социальных сетях", "Баннерная и гиперконтекстная реклама",
                 "Контекстная реклама", "Тизерные сети"],
        forbidden_note="Для этого оффера запрещены Instagram, Facebook, SMS-рассылки, push, cashback, "
                       "мотивированный трафик и контекстная реклама на бренд. "
                       "Мы используем только разрешённые источники.",
        risk="Банк вправе отказать в открытии счёта. За оформление заявки деньги не берутся.",
        offer_name="Совкомбанк — расчётный счёт",
        extra_header_note="Это не является официальным сайтом Совкомбанка.",
    ),
    dict(
        slug="loko-rko-979", offer="979", erid="2W5zFFxcWrk",
        brand="ЛОКО Банк — расчётный счёт для бизнеса (РКО)",
        bank="ЛОКО Банк",
        title="РКО в ЛОКО Банке: открытие онлайн за 0 ₽ и ставка до 9,25 %",
        h1="Расчётный счёт в ЛОКО Банке: открытие онлайн за 0 ₽, ставка до 9,25 %",
        lead="Откройте РКО в ЛОКО Банке: удалённая регистрация ИП и ООО, открытие и обслуживание счёта 0 ₽, "
             "платежные поручения бесплатно, переводы физлицам до 2 млн ₽ и ставка по депозиту до 9,25 %. "
             "Оставьте заявку — банк свяжется с вами.",
        desc="РКО в ЛОКО Банке: открытие онлайн за 0 ₽, обслуживание 0 ₽, ставка по депозиту до 9,25 %. "
             "Оставьте заявку.",
        facts=[("Открытие и обслуживание", "0 ₽"), ("Ставка по депозиту", "До 9,25 %"),
               ("Переводы физлицам", "До 2 млн ₽")],
        target="Открытие счёта ИП или ООО с активацией. Активация — три операции на общую сумму от 30 000 ₽ "
               "в течение 90 дней с открытия, снятие не менее 300 000 ₽ с бизнес-карты или среднедневной "
               "остаток не менее 100 000 ₽ в течение 30 дней",
        price_rows=[("Открытие и активация счёта", "3 750 ₽"),
                    ("Акция при открытии счёта с партнёром", "5 000 ₽")],
        extra_rows=[("Как открыть", "Онлайн: заявка, загрузка документов, реквизиты без визита в банк"),
                   ("Что входит", "Бизнес-карта, эквайринг, СБП, платёжные поручения, сервис «Светофор»"),
                   ("География", "Москва, Санкт-Петербург и регионы РФ по гео открытия счёта"),
                   ("Ограничение", "Банк вправе запросить дополнительные документы и подтверждение бизнеса")],
        allowed=["Контентные сайты (SEO-трафик)", "Реклама в группах в социальных сетях", "Баннерная реклама",
                 "Гиперконтекст", "Контекстная реклама", "Брокерский трафик"],
        forbidden_note="Для этого оффера запрещены SMS и email-рассылки, push, cashback, мотивированный трафик, "
                       "корегистрация, попапы и дорвеи. Мы используем только разрешённые источники.",
        risk="Банк вправе отказать в открытии счёта. За оформление заявки деньги не берутся.",
        offer_name="ЛОКО Банк — расчётный счёт",
    ),
    dict(
        slug="pspb-ekv", offer="443", erid="2W5zFJBn4ru",
        brand="Промсвязьбанк — РКО и торговый эквайринг",
        bank="Промсвязьбанк",
        title="РКО и эквайринг в Промсвязьбанке: комиссия 0,9 % и QR от 0,4 %",
        h1="РКО с торговым эквайрингом в Промсвязьбанке: 0,9 % с карты и от 0,4 % по QR",
        lead="Откройте расчётный счёт с эквайрингом в Промсвязьбанке: комиссия 0,9 % с карты и от 0,4 % по QR, "
             "бесплатное оборудование и поддержка, обслуживание счёта без абонентской платы. "
             "Оставьте заявку — банк рассмотрит её и свяжется с вами.",
        desc="РКО и эквайринг в Промсвязьбанке: комиссия 0,9 % с карты и от 0,4 % по QR, "
             "оборудование бесплатно. Оставьте заявку.",
        facts=[("Эквайринг с карты", "0,9 %"), ("Эквайринг по QR", "От 0,4 %"),
               ("Обслуживание счёта", "Без абонентской платы")],
        target="Открытие расчётного счёта на платном тарифе с подключением торгового эквайринга",
        price_rows=[("Открытие и активация РКО с эквайрингом", "9 000 ₽")],
        extra_rows=[("Что входит", "Торговый эквайринг, бесплатное оборудование, поддержка банка, "
                    "отсутствие абонентской платы за ведение счёта"),
                   ("Кому подходит", "Предпринимателям и компаниям 18+ с российским гражданством, "
                    "торгующим в рознице или онлайн"),
                   ("География", "РФ, кроме Крыма и новых регионов"),
                   ("Как считается выплата", "Заявки фиксируются за источником; банк может запросить "
                    "дополнительные документы")],
        allowed=["Контентные сайты", "Реклама в социальных сетях", "Баннерная реклама", "E-mail по согласованию"],
        forbidden_note="Для этого оффера запрещены мессенджеры и SMS, push, попапы, тизерные сети и мобильный "
                       "трафик. Мы используем только разрешённые источники.",
        risk="Банк вправе отказать в открытии счёта. За оформление заявки деньги не берутся.",
        offer_name="Промсвязьбанк — РКО и эквайринг",
    ),
]


def esc(s):
    return (s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
             .replace('"', "&quot;"))


def facts_html(rows):
    return "\n".join(
        f'        <li><b>{esc(k)}</b><span>{esc(v)}</span></li>' for k, v in rows)


def price_rows_html(rows):
    return "\n".join(
        f'        <li><b>{esc(k)}</b><span>{esc(v)}</span></li>' for k, v in rows)


def build(o):
    slug, offer, erid = o["slug"], o["offer"], o["erid"]
    d = os.path.join(ROOT, slug)
    os.makedirs(d, exist_ok=True)
    for f in ("common.js", "form.js", "styles.css", "favicon.svg"):
        shutil.copyfile(os.path.join(TPL, f), os.path.join(d, f))

    with open(os.path.join(TPL, "index.html"), encoding="utf-8") as fh:
        tpl = fh.read()

    header_note = ""
    if o.get("extra_header_note"):
        header_note = (f'    <div class="ad-note">{esc(o["extra_header_note"])}</div>\n')

    page = f'''<!doctype html>
<html lang="ru">
<head>
  <link rel="canonical" href="https://kasper-vercel.vercel.app/arb/{slug}/"/>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(o["title"])} | Каспер</title>
<meta name="description" content="{esc(o["desc"])}">
<meta property="og:image" content="https://kasper-vercel.vercel.app/og.jpg">
<meta property="og:type" content="website">
<meta property="og:title" content="{esc(o["title"])}">
<meta property="og:description" content="{esc(o["desc"])}">
<meta property="og:url" content="https://kasper-vercel.vercel.app/arb/{slug}/">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{esc(o["title"])}">
<meta name="twitter:description" content="{esc(o["desc"])}">
<meta name="twitter:image" content="https://kasper-vercel.vercel.app/og.jpg">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="styles.css">

<script type="application/ld+json">
{{
  "@context": "https://schema.org",
  "@graph": [
    {{
      "@type": "WebPage",
      "@id": "https://kasper-vercel.vercel.app/arb/{slug}/#webpage",
      "url": "https://kasper-vercel.vercel.app/arb/{slug}/",
      "name": {esc(json_str(o["title"]))},
      "description": {esc(json_str(o["desc"]))},
      "inLanguage": "ru-RU",
      "isPartOf": {{
        "@id": "https://kasper-vercel.vercel.app/#website"
      }},
      "breadcrumb": {{
        "@id": "https://kasper-vercel.vercel.app/arb/{slug}/#breadcrumb"
      }},
      "publisher": {{
        "@id": "https://kasper-vercel.vercel.app/#organization"
      }},
      "slogan": "Реклама",
      "about": {{
        "@type": "Organization",
        "name": "Каспер",
        "url": "https://kasper-vercel.vercel.app/"
      }},
      "identifier": {{
        "@type": "PropertyValue",
        "name": "ERID",
        "value": "{erid}"
      }}
    }},
    {{
      "@type": "BreadcrumbList",
      "itemListElement": [
        {{
          "@type": "ListItem",
          "position": 1,
          "name": "Главная",
          "item": "https://kasper-vercel.vercel.app/"
        }},
        {{
          "@type": "ListItem",
          "position": 2,
          "name": "Рекламные страницы",
          "item": "https://kasper-vercel.vercel.app/arb"
        }},
        {{
          "@type": "ListItem",
          "position": 3,
          "name": {esc(json_str(o["offer_name"]))},
          "item": "https://kasper-vercel.vercel.app/arb/{slug}/"
        }}
      ]
    }}
  ]
}}
</script>
</head>
<body>

<div class="risk-note">
  <div class="wrap">
    <b>Предупреждение о рисках.</b> Реклама финансовых услуг. {esc(o["risk"])}
  </div>
</div>

<header class="top">
  <div class="wrap">
    <div class="brand">Заявка на подключение <span>{esc(o["brand"])}</span></div>
    <div class="ad-badge">Реклама</div>
{header_note}  </div>
</header>

<main class="wrap">

  <h1>{esc(o["h1"])}</h1>
  <p class="lead-text">{esc(o["lead"])}</p>

  <div class="panel">
    <ul class="facts">
{facts_html(o["facts"])}
    </ul>
  </div>

  <section>
    <div class="panel">
      <h2>Оставить заявку</h2>
      <div class="cta-block">
        <form data-endpoint="https://fcn-tracker-495.spru.run/lead" method="POST" action="https://fcn-tracker-495.spru.run/lead" novalidate>
          <input type="hidden" name="offer_id" value="{offer}">
          <input type="hidden" name="source" value="landing-{offer}">
          <input type="hidden" name="sub1" value="landing-{offer}">
          <input type="hidden" name="sub2" value="">
          <input type="hidden" name="sub3" value="">
          <input type="hidden" name="sub4" value="">
          <input type="hidden" name="sub5" value="">
          <input type="hidden" name="sub6" value="">
          <input type="hidden" name="utm_source" value="">
          <input type="hidden" name="utm_medium" value="">
          <input type="hidden" name="utm_campaign" value="">

          <div class="grid-2">
            <div>
              <label class="field" for="name">Ваше имя</label>
              <input id="name" type="text" name="name" autocomplete="name" placeholder="Как к вам обращаться" required>
            </div>
            <div>
              <label class="field" for="phone">Телефон</label>
              <input id="phone" type="tel" name="phone" autocomplete="tel" placeholder="+7 900 000-00-00" required>
            </div>
          </div>
          <label class="consent">
            <input type="checkbox" name="consent" value="1" required>
            <span>Я согласен на обработку персональных данных и принимаю <a href="policy.html">политику конфиденциальности</a>.</span>
          </label>
          <p class="hint" style="margin-top:0">Оставьте контакты — мы свяжемся с вами и подскажем, как оформить заявку у банка. Данные обрабатываются по политике конфиденциальности.</p>
          <div class="btn-row">
            <button class="btn" type="submit">Отправить заявку</button>
          </div>
          <p class="toast" role="alert"></p>
        </form>

        <p class="hint">Заявка принимается на странице партнёра — банка-рекламодателя. Нажмите кнопку: откроется официальная страница партнёра с нашим партнёрским кодом, там нужно указать имя и телефон. Данные передаются партнёру напрямую — наш сайт их не собирает.</p>
        <div class="btn-row">
          <a class="btn" href="https://fcn-tracker-495.spru.run/click?offer_id={offer}&amp;sub1=landing-{offer}" target="_blank" rel="nofollow noopener">Перейти к заявке — {esc(o["offer_name"])}</a>
        </div>
        <p class="hint">Нажимая кнопку, вы переходите на страницу партнёра. Заявка не является публичной офертой. <a href="policy.html">Политика обработки персональных данных</a>.</p>
      </div>
    </div>
  </section>

  <section>
    <h2>Как проходит заявка</h2>
    <div class="steps">
      <div class="step">
        <div class="n">Шаг 1</div>
        <h3>Заявка</h3>
        <p>Нажмите кнопку перехода и оставьте заявку на странице партнёра.</p>
      </div>
      <div class="step">
        <div class="n">Шаг 2</div>
        <h3>Рассмотрение</h3>
        <p>Банк проверяет заявку и связывается с вами.</p>
      </div>
      <div class="step">
        <div class="n">Шаг 3</div>
        <h3>Счёт и активация</h3>
        <p>Счёт открывается, дальше нужно выполнить условия активации.</p>
      </div>
    </div>
  </section>

  <section>
    <h2>Условия по продукту</h2>
    <div class="panel">
      <ul class="facts">
        <li><b>Целевое действие</b><span>{esc(o["target"])}</span></li>
{price_rows_html(o["price_rows"])}
{price_rows_html(o["extra_rows"])}
      </ul>
    </div>
  </section>

  <section>
    <div class="panel">
      <h2>Разрешённые источники трафика</h2>
      <ul class="facts">
{chr(10).join(f'        <li><b>Источник</b><span>{esc(a)}</span></li>' for a in o["allowed"])}
      </ul>
      <p class="hint">{esc(o["forbidden_note"])}</p>
    </div>
  </section>

  <section>
    <div class="panel">
      <h2>Важно знать</h2>
      <p class="lead-text">Услуги и тарифы устанавливаются банком. Банк вправе отказать в обслуживании. Информация на странице не является публичной офертой.</p>
    </div>
  </section>

<p class="backhub"><a href="/arb?utm_source=arbhub&amp;utm_medium=internal&amp;utm_campaign=arb-hub" rel="nofollow">Другие рекламные страницы</a></p>
</main>

<footer class="site">
  <div class="wrap">
    <p>Справочная информация, не является публичной офертой. Решение о подключении принимает {esc(o["bank"])}.</p>
    <p><a href="policy.html">Политика обработки персональных данных</a></p>
  </div>
</footer>

<div class="erid-bar">
  <div class="wrap">
    <span>Реклама</span>
    <span>erid: {erid}</span>
  </div>
</div>

<script src="common.js"></script>
<script>
(function(){{
  try{{
    var q=new URLSearchParams(location.search);
    var ks=["sub1","sub2","sub3","sub4","sub5","sub6","utm_source","utm_medium","utm_campaign","utm_content","utm_term"];
    var any=false, i, v;
    document.querySelectorAll('a[href*="fcn-tracker-495.spru.run/click"]').forEach(function(a){{
      var u=new URL(a.href);
      for(i=0;i<ks.length;i++){{ v=q.get(ks[i]); if(v){{ u.searchParams.set(ks[i], v); any=true; }} }}
      a.href=u.toString();
    }});
  }}catch(e){{}}
}})();
</script>
<script>(function(){{try{{var p=new URLSearchParams(location.search);var s1=p.get("sub1")||(p.get("utm_source")?p.get("utm_source"):"site-kasper-vercel");var s2=p.get("sub2")||s1;var q=new URLSearchParams({{offer_id:"svc-marketing",sub1:s1,sub2:s2,sub3:p.get("sub3")||"",sub4:p.get("sub4")||"",sub5:p.get("sub5")||"",sub6:p.get("sub6")||"",utm_source:p.get("utm_source")||"",utm_medium:p.get("utm_medium")||"",utm_campaign:p.get("utm_campaign")||"",utm_content:p.get("utm_content")||"",path:location.pathname}});new Image().src="https://fcn-tracker-495.spru.run/pv?"+q.toString();}}catch(e){{}}}})();</script>
  <script src="form.js"></script>
</body>
</html>
'''
    with open(os.path.join(d, "index.html"), "w", encoding="utf-8") as fh:
        fh.write(page)

    # Политика: берём шаблон и меняем банк, ERID, ссылки.
    with open(os.path.join(TPL, "policy.html"), encoding="utf-8") as fh:
        pol = fh.read()
    pol = pol.replace("Промсвязьбанк — расчётный счёт для бизнеса: заявка", o["offer_name"])
    pol = pol.replace("Промсвязьбанк — расчётный счёт", o["offer_name"])
    pol = pol.replace("Промсвязьбанк", o["bank"])
    pol = pol.replace("pspb-rko", slug)
    pol = pol.replace("2W5zFK8dcHf", erid)
    pol = pol.replace("offer_id=360", f"offer_id={offer}")
    pol = pol.replace("landing-360", f"landing-{offer}")
    pol = pol.replace("Расчётный счёт для бизнеса: заявка", o["offer_name"])
    with open(os.path.join(d, "policy.html"), "w", encoding="utf-8") as fh:
        fh.write(pol)
    print("готово:", slug, offer, erid)


def json_str(s):
    import json
    return json.dumps(s, ensure_ascii=False)


if __name__ == "__main__":
    for o in OFFERS:
        build(o)
