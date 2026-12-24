import { expect, test } from "bun:test";
import { brandHtml, brandNameFrom, cleanBrandLogo, cleanBrandName } from "./branding";

const PAGE = `<!doctype html><html lang="en"><head>
<link rel="icon" type="image/ico" href="./favicon-abc.ico">
<title>Frostfire Forge - Register</title></head><body>
<a class="site-brand" href="/" aria-label="Frostfire Forge home"><img src="./logo-abc.png" alt=""><span class="site-brand-name">Frostfire Forge</span></a>
<p class="register-subtitle">Join Frostfire Forge and begin your adventure</p>
<div class="loading-brand"><img src="./logo-abc.png"><span>Frostfire Forge</span></div>
<p>Frostfire Forge stays in body text</p>
</body></html>`;

test("cleanBrandName trims, flattens control characters and caps at 40", () => {
  expect(cleanBrandName(undefined)).toBe("");
  expect(cleanBrandName("   ")).toBe("");
  expect(cleanBrandName("  Moon Realm \n")).toBe("Moon Realm");
  expect(cleanBrandName("a\nb")).toBe("a b");
  expect(cleanBrandName("x".repeat(60))).toBe("x".repeat(40));
});

test("brandNameFrom takes BRAND_NAME, else GAME_NAME, and nothing for the engine's own name", () => {
  expect(brandNameFrom("Moon Realm", "Mystika")).toBe("Moon Realm");
  expect(brandNameFrom(undefined, "Mystika")).toBe("Mystika");
  expect(brandNameFrom("  ", " Mystika ")).toBe("Mystika");
  expect(brandNameFrom(undefined, "Frostfire Forge")).toBe("");
  expect(brandNameFrom(undefined, undefined)).toBe("");
});

test("brandHtml swaps the name, escapes it, and leaves the images alone", async () => {
  const name = `<b>"Moon" & $& Realm`;
  const html = await brandHtml(new Response(PAGE), name).text();

  expect(html).toContain("<title>&lt;b&gt;\"Moon\" &amp; $&amp; Realm - Register</title>");
  expect(html).toContain(`<span class="site-brand-name">&lt;b&gt;"Moon" &amp; $&amp; Realm</span>`);
  expect(html).toContain(`aria-label="&lt;b&gt;&quot;Moon&quot; &amp; $&amp; Realm home"`);
  expect(html).toContain(`<html lang="en" data-brand-name="&lt;b&gt;&quot;Moon&quot; &amp; $&amp; Realm">`);
  expect(html).toContain("Join &lt;b&gt;");
  expect(html).toContain(`<div class="loading-brand"><img src="./logo-abc.png"><span>&lt;b&gt;`);
  expect(html).toContain(`href="./favicon-abc.ico"`);
  expect(html).not.toContain("<b>");
  expect(html).toContain("<p>Frostfire Forge stays in body text</p>");
});

test("cleanBrandLogo takes a path on this site or a web address, and nothing else", () => {
  expect(cleanBrandLogo(" /img/moon.png ")).toBe("/img/moon.png");
  expect(cleanBrandLogo("https://example.com/moon.png?v=2")).toBe("https://example.com/moon.png?v=2");
  for (const bad of [undefined, "", "moon.png", "//example.com/a.png", "javascript:alert(1)", "/img/a b.png", '/img/a".png', "data:image/png;base64,AA"]) {
    expect(cleanBrandLogo(bad)).toBe("");
  }
});

test("brandHtml puts the logo in the brand headers and on the page for the tools, with or without a name", async () => {
  const page = PAGE.replace("</body>", '<span class="tl-brand-mark"><img src="./logo-abc.png"></span><img src="./other.png"></body>');
  for (const name of ["", "Moon Realm"]) {
    const html = await brandHtml(new Response(page), name, "/img/moon.png?a=1&b=2").text();
    expect(html).toContain('data-brand-logo="/img/moon.png?a=1&amp;b=2"');
    expect(html).not.toContain("logo-abc.png");
    expect(html).toContain('<img src="./other.png">');
    expect(html).toContain(`<title>${name || "Frostfire Forge"} - Register</title>`);
  }
});

test("brandHtml without a name leaves the page as it was", async () => {
  expect(await brandHtml(new Response(PAGE), "").text()).toBe(PAGE);
});
