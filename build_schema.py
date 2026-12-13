#!/usr/bin/env python3
"""Инъекция schema.org JSON-LD на страницы сайта «Каспер».
Запуск: python3 build_schema.py
Скрипт идемпотентен: старые блоки ld+json удаляются перед вставкой.
"""
import json, re, os, html

BASE = "https://kasper-vercel.vercel.app"
ROOT = os.path.dirname(os.path.abspath(__file__))

ORG = {
    "@type": "Organization",
    "@id": BASE + "/#organization",
    "name": "Каспер",
    "url": BASE + "/",
    "logo": {"@type": "ImageObject", "url": BASE + "/og.jpg"},
    "image": BASE + "/og.jpg",
    "description": "Рекламные услуги для предпринимателей и самозанятых: аудит рекламы, Яндекс Директ, лендинги, сайты под ключ и ведение рекламы.",
    "areaServed": {"@type": "Country", "name": "Россия"},
    "sameAs": ["https://finobzory-kasper.blogspot.com/"]
}

PROVIDER = {
    "@type": "ProfessionalService",
    "@id": BASE + "/#business",
    "name": "Каспер — рекламные услуги",
    "description": "Аудит рекламы, настройка Яндекс Директ, лендинги и сайты под ключ, ведение рекламы. Самозанятый (НПД).",
    "areaServed": {"@type": "Country", "name": "Россия"},
    "priceRange": "2400-14400 RUB",
    "url": BASE + "/",
    "sameAs": ["https://finobzory-kasper.blogspot.com/"],
    "parentOrganization": {"@id": BASE + "/#organization"}
}

SERVICES = [
    ("/uslugi/audit", "Аудит рекламы", "2400"),
    ("/uslugi/direct", "Настройка Яндекс Директ", "5600"),
    ("/uslugi/landing", "Лендинг под ключ", "12000"),
    ("/uslugi/site", "Сайт под ключ", "14400"),
    ("/uslugi/vedenie", "Ведение рекламы", "12000"),
    ("/uslugi/seo", "SEO-аудит сайта", "9800"),
    ("/uslugi/analitika", "Настройка аналитики", "7900"),
    ("/uslugi/content", "Контент-пакет на месяц", "9800"),
    ("/uslugi/konsultaciya", "Консультация 60 минут", "4900"),
    ("/uslugi/telegram", "Ведение Telegram-канала", "16000"),
]

MAGNETS = [
    ("checklist-seo", "Чек-лист SEO-аудита: 30 проверок, которые находят блокировки индексации"),
    ("checklist-analitika", "Чек-лист настройки Метрики и целей: 20 пунктов"),
    ("checklist-kontent", "План контента на месяц: как собрать 8 постов, не сжигая неделю"),
]

DATE = "2026-12-13"


def read(p):
    with open(os.path.join(ROOT, p), encoding="utf-8") as f:
        return f.read()


def write(p, s):
    with open(os.path.join(ROOT, p), "w", encoding="utf-8") as f:
        f.write(s)


def strip_jsonld(s):
    return re.sub(r'\s*<script type="application/ld\+json">.*?</script>', '', s, flags=re.S)


def inject(s, data):
    block = ('\n<script type="application/ld+json">\n'
             + json.dumps(data, ensure_ascii=False, indent=2)
             + '\n</script>\n')
    if '</head>' not in s:
        raise RuntimeError('no </head>')
    return s.replace('</head>', block + '</head>', 1)


def meta(s, name):
    m = re.search(r'<meta\s+property="%s"\s+content="([^"]*)"' % re.escape(name), s)
    if m:
        return html.unescape(m.group(1))
    m = re.search(r'<meta\s+name="%s"\s+content="([^"]*)"' % re.escape(name), s)
    if m:
        return html.unescape(m.group(1))
    return ''


def h1(s):
    m = re.search(r'<h1[^>]*>(.*?)</h1>', s, re.S)
    if not m:
        return ''
    t = re.sub(r'<[^>]+>', ' ', m.group(1))
    return html.unescape(re.sub(r'\s+', ' ', t)).strip()


def title(s):
    m = re.search(r'<title>(.*?)</title>', s, re.S)
    return html.unescape(m.group(1).strip()) if m else ''


def visible_faq(s):
    """Вопросы/ответы из видимых <details class="faq-item">."""
    out = []
    for m in re.finditer(r'<details class="faq-item"><summary>(.*?)</summary><p>(.*?)</p></details>', s, re.S):
        q = html.unescape(re.sub(r'<[^>]+>', '', m.group(1))).strip()
        a = html.unescape(re.sub(r'<[^>]+>', '', m.group(2))).strip()
        if q:
            out.append((q, a))
    return out


def faq_headings(s):
    """Вопросы из секции «Частые вопросы»: <div class="faq-item"><h3>..</h3><p>..</p>."""
    sec = re.search(r'<h2>Частые вопросы</h2>(.*?)</section>', s, re.S)
    region = sec.group(1) if sec else ''
    out = []
    for m in re.finditer(r'<div class="faq-item"><h3>(.*?)</h3><p>(.*?)</p></div>', region, re.S):
        q = html.unescape(re.sub(r'<[^>]+>', '', m.group(1))).strip()
        a = html.unescape(re.sub(r'<[^>]+>', '', m.group(2))).strip()
        if q:
            out.append((q, a))
    return out


def faq_node(items):
    return {
        "@type": "FAQPage",
        "mainEntity": [
            {"@type": "Question", "name": q,
             "acceptedAnswer": {"@type": "Answer", "text": a}}
            for q, a in items
        ]
    }


def breadcrumb(items):
    """items: [(name, url_or_None)]"""
    lst = []
    for i, (name, url) in enumerate(items, start=1):
        node = {"@type": "ListItem", "position": i, "name": name}
        if url:
            node["item"] = url
        lst.append(node)
    return {"@type": "BreadcrumbList", "itemListElement": lst}


def graph(nodes):
    return {"@context": "https://schema.org", "@graph": nodes}


def common():
    """Узлы, на которые ссылаются все страницы: организация, исполнитель, сайт."""
    return [ORG, PROVIDER,
            {"@type": "WebSite", "@id": BASE + "/#website", "url": BASE + "/",
             "name": "Каспер — рекламные услуги для предпринимателей",
             "inLanguage": "ru-RU", "publisher": {"@id": BASE + "/#organization"}}]


def inject_graph(path, nodes):
    s = strip_jsonld(read(path))
    write(path, inject(s, graph(nodes)))


# ---------- главная ----------
def do_index():
    s = read('index.html')
    faq = visible_faq(s)
    # только видимый блок FAQ из секции #faq (мини-блок в форме не дублируем)
    sec = re.search(r'<section id="faq".*?</section>', s, re.S)
    region = sec.group(0) if sec else s
    main_faq = []
    for m in re.finditer(r'<details class="faq-item"><summary>(.*?)</summary><p>(.*?)</p></details>', region, re.S):
        main_faq.append((html.unescape(re.sub(r'<[^>]+>', '', m.group(1))).strip(),
                         html.unescape(re.sub(r'<[^>]+>', '', m.group(2))).strip()))
    nodes = [
        ORG,
        PROVIDER,
        {"@type": "WebSite", "@id": BASE + "/#website", "url": BASE + "/",
         "name": "Каспер — рекламные услуги для предпринимателей",
         "inLanguage": "ru-RU", "publisher": {"@id": BASE + "/#organization"}},
        {"@type": "WebPage", "@id": BASE + "/#webpage", "url": BASE + "/",
         "name": title(s), "description": meta(s, "description"),
         "isPartOf": {"@id": BASE + "/#website"}, "inLanguage": "ru-RU",
         "primaryImageOfPage": {"@id": BASE + "/#primaryimage"},
         "about": {"@id": BASE + "/#business"}},
        {"@type": "ImageObject", "@id": BASE + "/#primaryimage",
         "url": BASE + "/og.jpg", "contentUrl": BASE + "/og.jpg", "width": 1200, "height": 630},
    ]
    for path, name, price in SERVICES:
        nodes.append({
            "@type": "Service",
            "@id": BASE + path + "#service",
            "name": name,
            "serviceType": name,
            "url": BASE + path,
            "provider": {"@id": BASE + "/#business"},
            "areaServed": {"@type": "Country", "name": "Россия"},
            "offers": {"@type": "Offer", "price": price, "priceCurrency": "RUB",
                       "availability": "https://schema.org/InStock",
                       "url": BASE + path}
        })
    nodes.append(faq_node(main_faq))
    s2 = strip_jsonld(read('index.html'))
    write('index.html', inject(s2, graph(nodes)))
    print('index.html: FAQ вопросов =', len(main_faq))


# ---------- услуги ----------
def do_uslugi():
    for path, name, price in SERVICES:
        f = path.strip('/') + '.html'
        s = read(f)
        url = BASE + path
        desc = meta(s, 'description')
        faq = faq_headings(s) or visible_faq(s)
        nodes = [
            {"@type": "Service",
             "@id": url + "#service",
             "name": name,
             "serviceType": name,
             "description": desc,
             "url": url,
             "provider": {"@id": BASE + "/#business"},
             "areaServed": {"@type": "Country", "name": "Россия"},
             "inLanguage": "ru-RU",
             "offers": {"@type": "Offer", "price": price, "priceCurrency": "RUB",
                        "availability": "https://schema.org/InStock", "url": url}},
            {"@type": "WebPage", "@id": url + "#webpage", "url": url,
             "name": title(s), "description": desc, "inLanguage": "ru-RU",
             "isPartOf": {"@id": BASE + "/#website"},
             "breadcrumb": {"@id": url + "#breadcrumb"},
             "primaryImageOfPage": {"@id": BASE + "/#primaryimage"}},
            {"@type": "ImageObject", "@id": BASE + "/#primaryimage",
             "url": BASE + "/og.jpg", "contentUrl": BASE + "/og.jpg", "width": 1200, "height": 630},
            breadcrumb([("Главная", BASE + "/"), ("Услуги", BASE + "/#services"),
                        (name, url)]),
        ]
        if faq:
            nodes.append(faq_node(faq))
        inject_graph(f, nodes)
        print(f, 'ok, FAQ =', len(faq))


# ---------- статьи блога ----------
ARTICLES = [
    "20-oshibok-v-reklame", "cena-zayavki", "chek-list-proverka",
    "kak-sdat-zayavku-budu", "kak-svesti-byudzhet-v-direkte",
    "kak-vybrat-podryadchika-po-reklame", "lending-posle-lda", "lending-za-chas",
    "samozanyatyy-i-zakaz", "yandex-direct-nastroyka", "yandex-i-google",
]


def do_articles():
    for slug in ARTICLES:
        f = 'blog/%s.html' % slug
        s = read(f)
        url = BASE + '/blog/' + slug
        title_h1 = h1(s) or title(s)
        desc = meta(s, 'description')
        img = meta(s, 'og:image') or BASE + '/og.jpg'
        nodes = [
            {"@type": "Article",
             "@id": url + "#article",
             "headline": title_h1,
             "description": desc,
             "image": img,
             "datePublished": DATE,
             "dateModified": DATE,
             "inLanguage": "ru-RU",
             "mainEntityOfPage": {"@type": "WebPage", "@id": url + "#webpage"},
             "author": {"@type": "Organization", "name": "Каспер", "url": BASE + "/"},
             "publisher": {"@type": "Organization", "name": "Каспер", "url": BASE + "/",
                           "logo": {"@type": "ImageObject", "url": BASE + "/og.jpg"}}},
            {"@type": "WebPage", "@id": url + "#webpage", "url": url,
             "name": title(s), "description": desc, "inLanguage": "ru-RU",
             "isPartOf": {"@id": BASE + "/#website"},
             "breadcrumb": {"@id": url + "#breadcrumb"}},
            breadcrumb([("Главная", BASE + "/"), ("Блог", BASE + "/blog"),
                        (title_h1, url)]),
        ]
        inject_graph(f, nodes)
        print(f, 'ok')


# ---------- список блога ----------
def do_blog_index():
    s = read('blog/index.html')
    url = BASE + '/blog'
    desc = meta(s, 'description')
    posts = []
    for slug in ARTICLES:
        ps = read('blog/%s.html' % slug)
        purl = BASE + '/blog/' + slug
        posts.append({
            "@type": "BlogPosting",
            "@id": purl + "#article",
            "headline": h1(ps) or title(ps),
            "description": meta(ps, 'description'),
            "url": purl,
            "datePublished": DATE,
            "dateModified": DATE,
            "inLanguage": "ru-RU",
            "image": meta(ps, 'og:image') or BASE + '/og.jpg',
            "mainEntityOfPage": {"@type": "WebPage", "@id": purl + "#webpage"},
            "author": {"@type": "Organization", "name": "Каспер", "url": BASE + "/"},
            "publisher": {"@type": "Organization", "name": "Каспер", "url": BASE + "/",
                          "logo": {"@type": "ImageObject", "url": BASE + "/og.jpg"}}
        })
    nodes = [
        {"@type": "Blog", "@id": url + "#blog", "name": "Блог о рекламе — Каспер",
         "url": url, "description": desc, "inLanguage": "ru-RU",
         "publisher": {"@id": BASE + "/#organization"},
         "blogPost": [{"@id": p["@id"]} for p in posts]},
        {"@type": "CollectionPage", "@id": url + "#webpage", "url": url,
         "name": title(s), "description": desc, "inLanguage": "ru-RU",
         "isPartOf": {"@id": BASE + "/#website"},
         "breadcrumb": {"@id": url + "#breadcrumb"},
         "mainEntity": {"@type": "ItemList", "numberOfItems": len(posts),
                        "itemListElement": [
                            {"@type": "ListItem", "position": i, "url": p["url"], "name": p["headline"]}
                            for i, p in enumerate(posts, 1)]}},
        breadcrumb([("Главная", BASE + "/"), ("Блог", url)]),
    ] + posts
    inject_graph('blog/index.html', nodes)
    print('blog/index.html ok, статей =', len(posts))


# ---------- прочие страницы ----------
def simple(path, url, extra=None):
    s = read(path)
    desc = meta(s, 'description')
    node = {"@type": "WebPage", "@id": url + "#webpage", "url": url,
            "name": title(s), "description": desc, "inLanguage": "ru-RU",
            "isPartOf": {"@id": BASE + "/#website"},
            "breadcrumb": {"@id": url + "#breadcrumb"}}
    if extra:
        node.update(extra)
    nodes = [node, breadcrumb([("Главная", BASE + "/"), (title(s) or h1(s), url)])]
    inject_graph(path, nodes)
    print(path, 'ok')


def do_checklist():
    s = read('checklist.html')
    url = BASE + '/checklist'
    desc = meta(s, 'description')
    faq = visible_faq(s)
    nodes = [
        {"@type": "WebPage", "@id": url + "#webpage", "url": url,
         "name": title(s), "description": desc, "inLanguage": "ru-RU",
         "isPartOf": {"@id": BASE + "/#website"},
         "breadcrumb": {"@id": url + "#breadcrumb"}},
        breadcrumb([("Главная", BASE + "/"), ("Чек-лист", url)]),
    ]
    if faq:
        nodes.append(faq_node(faq))
    inject_graph('checklist.html', nodes)
    print('checklist.html ok, FAQ =', len(faq))


def do_magnets():
    for f_slug, h1_text in MAGNETS:
        f = f_slug + '.html'
        s = read(f)
        url = BASE + '/' + f_slug
        desc = meta(s, 'description')
        faq = faq_headings(s) or visible_faq(s)
        nodes = [
            {"@type": "WebPage", "@id": url + "#webpage", "url": url,
             "name": title(s), "description": desc, "inLanguage": "ru-RU",
             "isPartOf": {"@id": BASE + "/#website"},
             "breadcrumb": {"@id": url + "#breadcrumb"},
             "mainEntityOfPage": {"@id": url + "#webpage"}},
            breadcrumb([("Главная", BASE + "/"), ("Чек-листы", url)]),
        ]
        if faq:
            nodes.append(faq_node(faq))
        inject_graph(f, nodes)
        print(f, 'ok, FAQ =', len(faq))


# ---------- /arb ----------
ARB_SKIP = 'zaym-495-podbor'


def arb_items():
    out = []
    hub = read('arb/index.html')
    for m in re.finditer(r'href="/arb/([a-z0-9-]+)/"', hub):
        slug = m.group(1)
        if slug == ARB_SKIP:
            continue
        f = 'arb/%s/index.html' % slug
        s = read(f)
        out.append((slug, title(s), meta(s, 'description')))
    return out


def do_arb():
    items = arb_items()
    # хаб
    s = read('arb/index.html')
    url = BASE + '/arb'
    nodes = [
        {"@type": "CollectionPage", "@id": url + "#webpage", "url": url,
         "name": title(s), "description": meta(s, 'description'), "inLanguage": "ru-RU",
         "isPartOf": {"@id": BASE + "/#website"},
         "breadcrumb": {"@id": url + "#breadcrumb"},
         "mainEntity": {"@type": "ItemList", "numberOfItems": len(items),
                        "itemListElement": [
                            {"@type": "ListItem", "position": i,
                             "url": BASE + "/arb/%s/" % slug, "name": t}
                            for i, (slug, t, d) in enumerate(items, 1)]}},
        breadcrumb([("Главная", BASE + "/"), ("Рекламные страницы", url)]),
    ]
    inject_graph('arb/index.html', nodes)
    print('arb/index.html ok, лендингов =', len(items))
    # лендинги
    for slug, t, d in items:
        f = 'arb/%s/index.html' % slug
        s = read(f)
        lurl = BASE + '/arb/%s/' % slug
        er = ''
        m = re.search(r'erid:\s*([A-Za-z0-9]+)', s)
        if m:
            er = m.group(1)
        node = {
            "@type": "WebPage", "@id": lurl + "#webpage", "url": lurl,
            "name": t, "description": d, "inLanguage": "ru-RU",
            "isPartOf": {"@id": BASE + "/#website"},
            "breadcrumb": {"@id": lurl + "#breadcrumb"},
            "publisher": {"@id": BASE + "/#organization"},
            "slogan": "Реклама",
            "about": {"@type": "Organization", "name": "Каспер", "url": BASE + "/"}
        }
        if er:
            node["identifier"] = {"@type": "PropertyValue", "name": "ERID", "value": er}
        nodes = [node, breadcrumb([("Главная", BASE + "/"),
                                   ("Рекламные страницы", BASE + "/arb"),
                                   (h1(s) or t, lurl)])]
        inject_graph(f, nodes)
        print(f, 'ok', 'erid=' + er)


if __name__ == '__main__':
    do_index()
    do_uslugi()
    do_articles()
    do_blog_index()
    do_checklist()
    do_magnets()
    simple('kalkulyator/index.html', BASE + '/kalkulyator')
    simple('policy.html', BASE + '/policy')
    do_arb()
