import { describe, expect, it } from "vitest";
import { renderMarkdown, safeLink } from "../src/app/markdown/render.js";

/** Every tag name the renderer may emit. Anything else means raw HTML leaked through. */
const ALLOWED_TAGS = new Set(
  "p h1 h2 h3 h4 h5 h6 strong em del code pre ul ol li a br blockquote hr table thead tbody tr th td input".split(" "),
);
const ALLOWED_ATTRS = new Set(["href", "title", "target", "rel", "type", "disabled", "checked", "align", "class", "start", "aria-label"]);

/**
 * Checks the output as markup: every "<" opens an allowed tag with allowed,
 * quoted attributes, and every href passes safeLink. Escaped text may still
 * mention "onerror=" or "javascript:" as visible characters.
 */
function assertSafe(html: string) {
  const tags = [...html.matchAll(/<(\/?)([a-zA-Z][\w-]*)((?:\s+[a-z-]+(?:="[^"<>]*")?)*)\s*>/g)];
  expect(tags.length, "every < starts a well-formed tag").toBe((html.match(/</g) ?? []).length);
  for (const [whole, , name, attrs] of tags) {
    expect(ALLOWED_TAGS.has(name!.toLowerCase()), "tag " + whole).toBe(true);
    for (const attr of attrs!.matchAll(/([a-z-]+)(?:="([^"]*)")?/g)) {
      expect(ALLOWED_ATTRS.has(attr[1]!), "attribute " + attr[0] + " in " + whole).toBe(true);
      if (attr[1] === "href") {
        const decoded = attr[2]!
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&amp;/g, "&");
        expect(safeLink(decoded), "href " + attr[2]).not.toBeNull();
      }
    }
  }
}

describe("renderMarkdown structure", () => {
  it("renders headings, emphasis, lists, quotes, code and rules", () => {
    const html = renderMarkdown(
      "# 見出し\n\n## 小見出し\n\n**太字** と *斜体* と ~~削除~~\n\n- a\n- b\n\n1. one\n2. two\n\n> 引用\n\n`code`\n\n```js\nlet x = 1 < 2;\n```\n\n---",
    );
    expect(html).toContain("<h1>見出し</h1>");
    expect(html).toContain("<h2>小見出し</h2>");
    expect(html).toContain("<strong>太字</strong>");
    expect(html).toContain("<em>斜体</em>");
    expect(html).toContain("<del>削除</del>");
    expect(html).toContain("<ul>\n<li>a</li>");
    expect(html).toContain("<ol>\n<li>one</li>");
    expect(html).toContain("<blockquote>\n<p>引用</p>");
    expect(html).toContain("<code>code</code>");
    expect(html).toContain('<pre><code class="language-js">let x = 1 &lt; 2;');
    expect(html).toContain("<hr>");
    assertSafe(html);
  });

  it("renders GFM task lists as disabled checkboxes named by their item", () => {
    const html = renderMarkdown("- [x] done\n- [ ] todo");
    expect(html).toContain('<input type="checkbox" disabled="" checked="" aria-label="done"> done');
    expect(html).toContain('<input type="checkbox" disabled="" aria-label="todo"> todo');
    assertSafe(html);
  });

  it("names a task by the text of its own line, without markup and escaped", () => {
    const names = (text: string) => {
      const html = renderMarkdown(text);
      assertSafe(html);
      return [...html.matchAll(/<input [^>]*aria-label="([^"]*)"/g)].map((match) => match[1]);
    };
    expect(names('- [ ] **b** [link](/x/ "t") `a<b` "q" &amp; &\n  - [ ] child')).toEqual([
      "b link a&lt;b &quot;q&quot; &amp; &amp;",
      "child",
    ]);
    expect(names("- [ ] loose\n\n  second paragraph\n- [x] next")).toEqual(["loose", "next"]);
    expect(names('- [ ] <b title="x">y</b> " onclick="alert(1)')).toEqual([
      "&lt;b title=&quot;x&quot;&gt;y&lt;/b&gt; &quot; onclick=&quot;alert(1)",
    ]);
  });

  it("renders GFM tables", () => {
    const html = renderMarkdown("| a | b |\n|:--|--:|\n| 1 | 2 |");
    expect(html).toContain("<table>");
    expect(html).toContain('<th align="left">a</th>');
    expect(html).toContain('<td align="right">2</td>');
    assertSafe(html);
  });

  it("returns an empty string for empty input", () => {
    expect(renderMarkdown("")).toBe("");
    expect(renderMarkdown(undefined)).toBe("");
    expect(renderMarkdown(null)).toBe("");
  });
});

describe("renderMarkdown links", () => {
  it("opens external http(s) links in a new tab without opener", () => {
    const html = renderMarkdown("[site](https://example.com/a?b=1&c=2)");
    expect(html).toBe('<p><a href="https://example.com/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">site</a></p>\n');
  });

  it("keeps mailto, relative and hash links in the same tab", () => {
    expect(renderMarkdown("[m](mailto:a@example.com)")).toContain('<a href="mailto:a@example.com">m</a>');
    expect(renderMarkdown("[r](/products/)")).toContain('<a href="/products/">r</a>');
    expect(renderMarkdown("[r](../x/y.html)")).toContain('<a href="../x/y.html">r</a>');
    expect(renderMarkdown("[h](#section)")).toContain('<a href="#section">h</a>');
  });

  it("escapes link titles", () => {
    const html = renderMarkdown('[t](https://example.com "a\\" onclick=\\"x")');
    expect(html).toContain('title="a&quot; onclick=&quot;x"');
    assertSafe(html);
  });

  it("renders GFM autolinks and angle autolinks safely", () => {
    const bare = renderMarkdown("see https://example.com/x and www.example.org");
    expect(bare).toContain('<a href="https://example.com/x" target="_blank" rel="noopener noreferrer">https://example.com/x</a>');
    expect(bare).toContain('<a href="http://www.example.org" target="_blank" rel="noopener noreferrer">www.example.org</a>');
    expect(renderMarkdown("<https://example.com>")).toContain('href="https://example.com"');
    expect(renderMarkdown("<me@example.com>")).toContain('href="mailto:me@example.com"');
    assertSafe(bare);
  });
});

describe("renderMarkdown XSS", () => {
  const vectors: [string, string][] = [
    ["script tag", "<script>alert(1)</script>"],
    ["inline script tag", "hello <script>alert(1)</script> world"],
    ["img onerror", '<img src=x onerror="alert(1)">'],
    ["inline img onerror", "text <img src=x onerror=alert(1)> text"],
    ["svg onload", "<svg onload=alert(1)>"],
    ["iframe", '<iframe src="javascript:alert(1)"></iframe>'],
    ["style tag", "<style>body{display:none}</style>"],
    ["anchor tag", '<a href="javascript:alert(1)">x</a>'],
    ["details ontoggle", "<details open ontoggle=alert(1)>"],
    ["javascript link", "[x](javascript:alert(1))"],
    ["uppercase javascript link", "[x](JaVaScRiPt:alert(1))"],
    ["tab in scheme", "[x](java\tscript:alert(1))"],
    ["leading space", "[x](< javascript:alert(1)>)"],
    ["newline in scheme", "[x](<java\nscript:alert(1)>)"],
    ["entity encoded colon", "[x](javascript&#58;alert(1))"],
    ["hex entity encoded colon", "[x](javascript&#x3A;alert(1))"],
    ["named entity colon", "[x](javascript&colon;alert(1))"],
    ["entity encoded scheme", "[x](&#106;avascript:alert(1))"],
    ["percent encoded", "[x](%6Aavascript:alert(1))"],
    ["control char", "[x](\u0001javascript:alert(1))"],
    ["data url", "[x](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)"],
    ["vbscript", "[x](vbscript:msgbox(1))"],
    ["file url", "[x](file:///etc/passwd)"],
    ["javascript autolink", "<javascript:alert(1)>"],
    ["data autolink", "<data:text/html,<script>alert(1)</script>>"],
    ["reference link", "[x][r]\n\n[r]: javascript:alert(1)"],
    ["image with javascript", "![alt](javascript:alert(1))"],
    ["image onerror attempt", '![a" onerror="alert(1)](x.png)'],
    ["image data url", "![pic](data:image/svg+xml,<svg onload=alert(1)>)"],
    ["html in inline code", "`<script>alert(1)</script>`"],
    ["html in code block", "```\n<img src=x onerror=alert(1)>\n```"],
    ["html in table", "| a |\n|---|\n| <img src=x onerror=alert(1)> |"],
    ["html in task list", "- [ ] <b onmouseover=alert(1)>x</b>"],
    ["attribute breaking link", '[x](https://example.com/"onmouseover="alert(1))'],
    ["backslash protocol-relative", "[x](/\\evil.example)"],
    ["html comment", "<!-- <script>alert(1)</script> -->"],
    ["cdata", "<![CDATA[<script>alert(1)</script>]]>"],
  ];
  for (const [name, input] of vectors) {
    it("neutralizes " + name, () => assertSafe(renderMarkdown(input)));
  }

  it("shows raw HTML as text", () => {
    expect(renderMarkdown("<script>alert(1)</script>")).toBe("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(renderMarkdown("a <b>bold</b> c")).toBe("<p>a &lt;b&gt;bold&lt;/b&gt; c</p>\n");
  });

  it("renders entity-obfuscated schemes as plain text", () => {
    expect(renderMarkdown("[x](javascript&#58;alert(1))")).toBe("<p>x</p>\n");
    expect(renderMarkdown("[x](&#106;avascript:alert(1))")).toBe("<p>x</p>\n");
    expect(renderMarkdown("[q](/search?a=1&b=2)")).toContain('href="/search?a=1&amp;b=2"');
  });

  it("renders unsafe links as plain text", () => {
    expect(renderMarkdown("[click](javascript:alert(1))")).toBe("<p>click</p>\n");
    expect(renderMarkdown("[x](data:text/html,hi)")).toBe("<p>x</p>\n");
  });

  it("shows image alt text and never emits img", () => {
    expect(renderMarkdown("![商品写真](https://example.com/a.png)")).toBe("<p>商品写真</p>\n");
  });

  it("escapes HTML inside inline code", () => {
    expect(renderMarkdown("`<b>x</b>`")).toBe("<p><code>&lt;b&gt;x&lt;/b&gt;</code></p>\n");
  });
});

describe("safeLink", () => {
  it("accepts allowed schemes and relative links", () => {
    expect(safeLink("https://a.example")).toEqual({ href: "https://a.example", external: true });
    expect(safeLink("HTTP://a.example")?.external).toBe(true);
    expect(safeLink("mailto:a@b.example")?.external).toBe(true);
    expect(safeLink("//cdn.example/x")).toEqual({ href: "//cdn.example/x", external: true });
    expect(safeLink("/a/b")).toEqual({ href: "/a/b", external: false });
    expect(safeLink("a/b:c")).toEqual({ href: "a/b:c", external: false });
    expect(safeLink("?q=1")).toEqual({ href: "?q=1", external: false });
    expect(safeLink("#top")).toEqual({ href: "#top", external: false });
  });

  it("rejects other schemes and ambiguous values", () => {
    for (const value of [
      "javascript:alert(1)",
      " javascript:alert(1)",
      "\tjavascript:alert(1)",
      "java\nscript:alert(1)",
      "java\u0000script:alert(1)",
      "data:text/html,x",
      "vbscript:x",
      "blob:https://a.example/x",
      "ftp://a.example",
      "a:b",
      "javascript&#58;alert(1)",
      "&#106;avascript:alert(1)",
      "/\\evil.example",
      "",
      null,
      undefined,
    ]) {
      expect(safeLink(value), JSON.stringify(value)).toBeNull();
    }
  });
});
