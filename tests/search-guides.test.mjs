import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { searchGuides, searchGuidePath, searchGuideRoutes } from "../scripts/search-guide-registry.mjs";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");
const visible = html => html.replace(/<script\b[\s\S]*?<\/script>/gi, "");
const escaped = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const escapedAttr = text => escaped(text).replaceAll('"', '&quot;').replaceAll("'", '&#x27;');
const locales = JSON.parse(await read("app/guides/locales.json"));
const direction = code => ["ar", "fa", "he", "ur"].includes(code) ? "rtl" : "ltr";
const hreflang = code => code === "fil" ? "tl" : code;

test("publication validates full translations and safe slugs including year segments", () => {
  const script = `
import copy, hashlib, importlib.util, json, tempfile
from pathlib import Path
root = Path.cwd()
spec = importlib.util.spec_from_file_location('search_guides', root / 'scripts/build-search-guides.py')
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)
original = json.loads((builder.DATA / 'study.json').read_text())
for case in ('missing', 'english-clone', 'english-answer', 'numeric-slug', 'unsafe-slug'):
    guide = copy.deepcopy(original)
    guide['related'] = [builder.PILLAR]
    if case == 'missing':
        del guide['locales']['ja']
    elif case == 'english-clone':
        guide['locales']['hi'] = json.loads(json.dumps(guide['locales']['en'], sort_keys=True))
    elif case == 'english-answer':
        guide['locales']['hi']['answer'] = guide['locales']['en']['answer']
    else:
        guide['slug'] = 'choosing-an-app-blocker-for-2027' if case == 'numeric-slug' else '../2027'
    with tempfile.TemporaryDirectory() as directory:
        builder.DATA = Path(directory)
        path = builder.DATA / 'study.json'
        path.write_text(json.dumps(guide, ensure_ascii=False))
        review = {'uiSha256': hashlib.sha256((root / 'app/guides/search-ui.json').read_bytes()).hexdigest(), 'files': {'study.json': {'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'status': 'reviewed', 'locales': list(guide['locales'])}}}
        (builder.DATA / 'reviews.json').write_text(json.dumps(review))
        try:
            builder.load_guides()
        except ValueError as error:
            expected = 'Every guide must cover' if case == 'missing' else 'Invalid guide slug' if case == 'unsafe-slug' else 'Untranslated article copy'
            assert expected in str(error), str(error)
        else:
            assert case == 'numeric-slug', 'Publication allowed ' + case
`;
  const result = spawnSync("python3", ["-c", script], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
});

test("search guides publish reviewed, complete translations with matching visible content and metadata", async () => {
  assert.ok(searchGuides.length >= 4);
  assert.equal(searchGuideRoutes.length, searchGuides.length * locales.length);
  const reviews = JSON.parse(await read("app/guides/search-content/reviews.json"));
  const uiSource = await read("app/guides/search-ui.json");
  assert.equal(createHash("sha256").update(uiSource).digest("hex"), reviews.uiSha256);
  const ui = JSON.parse(uiSource);
  const localizedSources = JSON.parse(await read("app/guides/localized-sources.json"));
  const pillar = "block-distracting-apps-until-tasks-are-done";
  const pillarTitle = "How to block distracting apps until your tasks are done";
  const guideStrings = Object.fromEntries(await Promise.all(locales.map(async locale => [
    locale,
    locale === "en" ? { Integrations: "Integrations", [pillarTitle]: pillarTitle } : JSON.parse(await read(`translations/guides/${locale}.json`)).strings,
  ])));
  assert.deepEqual(Object.keys(ui).sort(), [...locales].sort());
  for (const copy of Object.values(ui)) {
    assert.deepEqual(Object.keys(copy).sort(), Object.keys(ui.en).sort());
    assert.ok(Object.values(copy).every(value => typeof value === "string" && value.trim()));
  }
  for (const [file, review] of Object.entries(reviews.files)) {
    assert.equal(review.status, "reviewed");
    assert.equal(createHash("sha256").update(await read(`app/guides/search-content/${file}`)).digest("hex"), review.sha256);
  }
  for (const guide of searchGuides) {
    assert.deepEqual(Object.keys(guide.locales).sort(), [...locales].sort());
    for (const [locale, copy] of Object.entries(guide.locales)) {
      const route = searchGuidePath(locale, guide.slug);
      const html = await read(`out${route}index.html`);
      const body = visible(html).replaceAll("&#x27;", "'").replaceAll("&quot;", '"');
      assert.equal((body.match(/<h1\b/g) || []).length, 1, route);
      assert.ok(body.includes(`<h1>${escaped(copy.title)}</h1>`), route);
      assert.ok(body.includes(escaped(copy.answer)), route);
      for (const key of ["answer", "toc", "faq", "related", "sources", "disclosure", "app", "play", "plans", "back"]) {
        assert.ok(body.includes(escaped(ui[locale][key])), `${route}: missing translated interface ${key}`);
      }
      if (locale !== "en") assert.ok(body.includes(escaped(ui[locale].translation)), `${route}: translation note`);
      assert.ok(html.includes(`<html lang="${locale}" dir="${direction(locale)}"`), route);
      assert.ok(html.includes(`rel="canonical" href="https://nonlate.app${route}"`), route);
      assert.ok(html.includes(`content="${escapedAttr(copy.description)}"`), route);
      assert.doesNotMatch(html, /<script(?![^>]*application\/ld\+json|[^>]*language-suggestion\.js)/i, route);
      assert.doesNotMatch(html, /<link\b(?=[^>]*rel="preload")[^>]*href="\/assets\/store-badges\//, route);
      assert.doesNotMatch(body, /<button\b/, `${route}: inert control`);
      const schema = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
      assert.equal(schema["@graph"].length, 2);
      const article = schema["@graph"].find(node => node["@type"] === "Article");
      assert.equal(article.headline, copy.title);
      assert.equal(article.mainEntityOfPage, `https://nonlate.app${route}`);
      assert.equal(article.datePublished, guide.published);
      assert.equal(article.dateModified, guide.updated ?? guide.published);
      assert.equal(article.inLanguage, locale);
      const crumbs = schema["@graph"].find(node => node["@type"] === "BreadcrumbList");
      assert.equal(crumbs.itemListElement[1].item, `https://nonlate.app/guides/${locale === 'en' ? '' : `${locale}/`}`);
      for (const section of copy.sections) {
        assert.ok(body.includes(`id="${section.id}"`), route);
        for (const paragraph of [...section.paragraphs, ...(section.steps || [])]) assert.ok(body.includes(escaped(paragraph)), `${route}: missing content`);
      }
      for (const faq of copy.faq) {
        assert.ok(body.includes(escaped(faq.question)), route);
        assert.ok(body.includes(escaped(faq.answer)), route);
      }
      const sources = html.match(/<section id="sources"[\s\S]*?<\/section>/)?.[0] ?? "";
      const home = locale === "en" ? "https://nonlate.app/" : `https://nonlate.app/${locale}/`;
      const internalSources = {
        "https://nonlate.app/#plans": { url: home + "#plans", label: ui[locale].plans },
        "https://nonlate.app/#integrations": { url: home + "#integrations", label: guideStrings[locale].Integrations },
        [`https://nonlate.app/guides/${pillar}/`]: { url: "https://nonlate.app" + searchGuidePath(locale, pillar), label: guideStrings[locale][pillarTitle] },
      };
      for (const source of guide.sources ?? []) {
        const localized = internalSources[source.url] ?? localizedSources[source.url]?.[locale];
        const { url, label } = localized ?? source;
        const language = localized ? locale : "en";
        const expected = `<a href="${escapedAttr(url)}" lang="${language}" hreflang="${hreflang(language)}" dir="${direction(language)}">${escaped(label)}</a>`;
        assert.ok(sources.includes(expected), `${route}: source ${url}`);
      }
      assert.ok(body.includes('href="https://apps.apple.com/app/id6759996284"'));
      assert.ok(body.includes('href="https://play.google.com/store/apps/details?id=com.nonlate.app"'));
    }
  }
});

test("search-guide alternates, menus and sitemap reference only available same-page translations", async () => {
  const sitemap = await read("out/sitemap.xml");
  for (const guide of searchGuides) {
    for (const locale of Object.keys(guide.locales)) {
      const route = searchGuidePath(locale, guide.slug);
      const html = await read(`out${route}index.html`);
      const alternates = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)];
      assert.equal(alternates.length, Object.keys(guide.locales).length + 1, route);
      for (const code of Object.keys(guide.locales)) {
        assert.ok(alternates.some(([, lang, url]) => lang === hreflang(code) && url === `https://nonlate.app${searchGuidePath(code, guide.slug)}`), route);
        assert.ok(html.includes(`href="${searchGuidePath(code, guide.slug)}" lang="${code}" hreflang="${hreflang(code)}"`));
      }
      assert.ok(alternates.some(([, lang, url]) => lang === "x-default" && url === `https://nonlate.app${searchGuidePath('en', guide.slug)}`));
      assert.ok(html.includes(searchGuidePath("ja", guide.slug)));
      assert.equal(sitemap.split(`<loc>https://nonlate.app${route}</loc>`).length - 1, 1);
      const related = visible(html).match(/<nav id="related"[\s\S]*?<\/nav>/)[0];
      assert.deepEqual([...related.matchAll(/href="([^"]+)"/g)].map(([, href]) => href), guide.related.map(slug => searchGuidePath(locale, slug)));
      assert.ok(sitemap.includes(`<loc>https://nonlate.app${route}</loc><lastmod>${guide.updated ?? guide.published}</lastmod>`), route);
    }
  }
});

test("section links use the localized guide title and URL", async () => {
  for (const guide of searchGuides.filter(item => item.sectionLinks)) {
    for (const locale of Object.keys(guide.locales)) {
      const route = searchGuidePath(locale, guide.slug);
      const html = visible(await read(`out${route}index.html`));
      for (const [sectionId, targets] of Object.entries(guide.sectionLinks)) {
        const section = html.split(`<section id="${sectionId}">`)[1]?.split("</section>")[0];
        assert.ok(section, `${route}#${sectionId}`);
        const rendered = [...section.matchAll(/<a href="([^"]+)" hreflang="([^"]+)">(.*?)<\/a>/g)];
        const expected = targets.map((target) => {
          const destination = searchGuides.find(item => item.slug === target);
          return [searchGuidePath(locale, target), hreflang(locale), escaped(destination.locales[locale].title)];
        });
        assert.deepEqual(rendered.map(([, ...link]) => link), expected, `${route}#${sectionId}`);
      }
    }
  }
});

test("original guides and Support link to related articles in every available language", async () => {
  const links = JSON.parse(await read("app/guides/related-links.json"));
  const ui = JSON.parse(await read("app/guides/search-ui.json"));
  const planning = JSON.parse(await read("app/guides/planning-locales.json"));
  for (const [slug, targets] of Object.entries(links)) {
    for (const locale of slug === "a-deadline-is-not-a-plan" ? planning : locales) {
      const route = slug === "support"
        ? (locale === "en" ? "/support/" : `/${locale}/support/`)
        : searchGuidePath(locale, slug);
      const html = visible(await read(`out${route}index.html`));
      const navs = [...html.matchAll(/<nav id="related"(?=[ >])[\s\S]*?<\/nav>/g)];
      assert.equal(navs.length, 1, route);
      const [nav] = navs[0];
      assert.ok(nav.includes(`lang="${locale}"`), route);
      assert.ok(nav.includes(`<h2>${escaped(ui[locale].related)}</h2>`), route);
      const rendered = [...nav.matchAll(/<a href="([^"]+)" hreflang="([^"]+)">(.*?)<\/a>/gi)];
      const expected = targets.map(target => {
        const guide = searchGuides.find(item => item.slug === target);
        return [searchGuidePath(locale, target), hreflang(locale), escaped(guide.locales[locale].title)];
      });
      assert.deepEqual(rendered.map(([, ...parts]) => parts), expected, route);
    }
  }
});

test("localized guide indexes expose descriptive topic navigation and one card per guide", async () => {
  const { topics, labels, summaries, updated } = JSON.parse(await read("app/guides/topics.json"));
  const sitemap = await read("out/sitemap.xml");
  for (const locale of locales) {
    const route = locale === "en" ? "/guides/" : `/guides/${locale}/`;
    const html = await read(`out${route}index.html`);
    const title = html.match(/<title>(.*?) \| Nonlate<\/title>/)[1];
    assert.ok(html.includes(`<h1>${title}</h1>`), route);
    assert.ok(sitemap.includes(`<loc>https://nonlate.app${route}</loc><lastmod>${updated}</lastmod>`), route);
    const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1];
    const heading = main.match(/<header class="guides-heading">([\s\S]*?)<\/header>/)[1];
    assert.ok(heading.includes(`<p>${escaped(summaries[locale])}</p>`), route);
    for (const key of ['name="description"', 'property="og:description"', 'name="twitter:description"']) {
      assert.ok(html.includes(`<meta ${key} content="${escapedAttr(summaries[locale])}"`), `${route}: ${key}`);
    }
    for (const [topic, slugs] of Object.entries(topics)) {
      const label = escaped(labels[locale][topic]);
      assert.ok(main.includes(`<a href="#${topic}">${label}</a>`), route);
      const prefix = `<section id="${topic}" class="guide-topic"><h2>${label}</h2>`;
      assert.ok(main.includes(prefix), route);
      const section = main.split(prefix)[1].split("</section>")[0];
      const cards = [...section.matchAll(/<h3><a\b[^>]+href="([^"]+)"/g)];
      assert.deepEqual(cards.map(([, href]) => href.split("/").at(-2)), slugs, route);
      assert.doesNotMatch(section, /<h2>/, route);
    }
  }
});

test("older guide sitemap dates match the published article schema", async () => {
  const sitemap = await read("out/sitemap.xml");
  const planning = JSON.parse(await read("app/guides/planning-locales.json"));
  for (const [slug, supportedLocales] of [
    ["block-distracting-apps-until-tasks-are-done", locales],
    ["best-productivity-app", locales],
    ["a-deadline-is-not-a-plan", planning],
  ]) {
    for (const locale of supportedLocales) {
      const route = searchGuidePath(locale, slug);
      const html = await read(`out${route}index.html`);
      const data = JSON.parse(html.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)[1]);
      const article = data["@graph"].find(node => node["@type"] === "Article");
      const canonical = `https://nonlate.app${route}`;
      assert.equal(article.mainEntityOfPage, canonical);
      assert.ok(sitemap.includes(`<loc>${canonical}</loc><lastmod>${article.dateModified}</lastmod>`), route);
    }
  }
});

test("all 47 indexes expose new guides in their actual language and retain old translations", async () => {
  for (const locale of locales) {
    const html = await read(`out/guides/${locale === "en" ? "" : `${locale}/`}index.html`);
    for (const guide of searchGuides) {
      const target = locale;
      const card = html.match(new RegExp(`<article[^>]*data-search-guide="${guide.slug}"[\\s\\S]*?<\\/article>`))[0];
      assert.ok(card.includes(`lang="${target}" dir="${direction(target)}"`), locale);
      assert.ok(card.includes(searchGuidePath(target, guide.slug)), locale);
      assert.ok(card.includes(escaped(guide.locales[target].title)), locale);
      assert.ok(!card.includes("Read in English"), locale);
    }
    assert.ok(html.includes("block-distracting-apps-until-tasks-are-done/"));
    assert.doesNotMatch(html, /<script(?![^>]*language-suggestion\.js)/i, locale);
  }
  // The guide index gains cards after Next exports its RSC payload. Legacy
  // client-side links must request the final HTML rather than the older payload.
  for (const slug of ["block-distracting-apps-until-tasks-are-done", "a-deadline-is-not-a-plan", "best-productivity-app"]) {
    const source = await read(`app/guides/${slug}/page.tsx`);
    assert.doesNotMatch(source, /<Link[^>]*href="\/guides\/"/);
    assert.match(source, /<a[^>]*href="\/guides\/"/);
  }
});
