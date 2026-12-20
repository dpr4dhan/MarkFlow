use comrak::nodes::NodeValue;
use comrak::plugins::syntect::SyntectAdapterBuilder;
use comrak::{
    markdown_to_html_with_plugins, parse_document, Arena, ExtensionOptions, Options, ParseOptions,
    Plugins, RenderOptions, RenderPlugins,
};

fn options() -> Options<'static> {
    let mut extension = ExtensionOptions::default();
    extension.strikethrough = true;
    extension.table = true;
    extension.autolink = true;
    extension.tasklist = true;
    extension.superscript = true;
    extension.footnotes = true;
    extension.description_lists = true;
    extension.multiline_block_quotes = true;
    extension.header_ids = Some(String::new());

    let mut parse = ParseOptions::default();
    parse.smart = true;

    let mut render = RenderOptions::default();
    render.escape = true; // do not pass raw HTML through
    render.unsafe_ = false;
    render.sourcepos = true; // emit data-sourcepos on blocks for Preview editing

    Options {
        extension,
        parse,
        render,
    }
}

/// Render Markdown source into safe, classed HTML.
///
/// Raw HTML is escaped (not passed through). Code fences are highlighted with
/// syntect using CSS classes only (no inline colors) so the frontend can apply
/// the MarkFlow monochrome palette.
///
/// Top-level blocks carry `data-sourcepos="startLine:startCol-endLine:endCol"`
/// so the Preview can map a click back to the exact Markdown source lines.
/// comrak's class-based syntect adapter omits the extra `<pre>` attributes, so
/// code blocks are annotated here from the parsed AST in document order.
pub fn render_markdown(source: &str) -> String {
    let options = options();
    let arena = Arena::new();
    let root = parse_document(&arena, source, &options);

    let code_sourcepos: Vec<String> = root
        .descendants()
        .filter_map(|node| {
            let data = node.data.borrow();
            match &data.value {
                NodeValue::CodeBlock(cb) if cb.info.trim() != "math" => {
                    Some(data.sourcepos.to_string())
                }
                _ => None,
            }
        })
        .collect();

    let adapter = SyntectAdapterBuilder::new().css().build();
    let mut render_plugins = RenderPlugins::default();
    render_plugins.codefence_syntax_highlighter = Some(&adapter);
    let plugins = Plugins {
        render: render_plugins,
    };

    let mut html = markdown_to_html_with_plugins(source, &options, &plugins);

    // The adapter (theme-less CSS mode) writes `<pre class="syntax-highlighting">`
    // without the attributes comrak passed in; restore data-sourcepos in order.
    const PRE_TAG: &str = "<pre class=\"syntax-highlighting\">";
    let mut out = String::with_capacity(html.len() + code_sourcepos.len() * 28);
    let mut search_from = 0;
    for sourcepos in &code_sourcepos {
        let Some(rel) = html[search_from..].find(PRE_TAG) else {
            break;
        };
        let at = search_from + rel;
        out.push_str(&html[search_from..at]);
        out.push_str("<pre class=\"syntax-highlighting\" data-sourcepos=\"");
        out.push_str(sourcepos);
        out.push_str("\">");
        search_from = at + PRE_TAG.len();
    }
    out.push_str(&html[search_from..]);
    html = out;

    html
}

#[cfg(test)]
mod tests {
    use super::render_markdown;

    #[test]
    fn renders_basic_markdown() {
        let html = render_markdown("# Hello\n\nA **bold** word and `code`.");
        assert!(html.contains("<h1"));
        assert!(html.contains("<strong>bold</strong>"));
        assert!(html.contains("<code>code</code>"));
    }

    #[test]
    fn escapes_raw_html() {
        let html = render_markdown("<script>alert('x')</script>");
        assert!(!html.contains("<script>"));
        assert!(html.contains("&lt;script&gt;"));
    }

    #[test]
    fn renders_code_fence_with_classes() {
        let html = render_markdown("```rs\nfn main() {}\n```\n");
        assert!(html.contains("<pre"));
        assert!(html.contains("syntax-highlighting"));
        assert!(html.contains("fn"));
        assert!(!html.contains("background-color"));
    }

    #[test]
    fn emits_sourcepos_on_blocks() {
        let source = "# Title\n\nA paragraph.\n\n- one\n- two\n\n> quoted\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```rs\nfn main() {}\n```\n";
        let html = render_markdown(source);
        assert!(html.contains("<h1 data-sourcepos=\"1:1-1:7\""));
        assert!(html.contains("<p data-sourcepos=\"3:1-3:12\""));
        assert!(html.contains("<ul data-sourcepos=\"5:1-7:0\""));
        assert!(html.contains("<blockquote data-sourcepos=\"8:1-8:8\""));
        assert!(html.contains("<table data-sourcepos=\"10:1-12:9\""));
        let pre_start = html.find("<pre").expect("pre tag present");
        let pre_open = html[pre_start..].split('>').next().unwrap_or("");
        assert!(
            pre_open.contains("data-sourcepos=\"14:1-16:3\""),
            "pre should carry data-sourcepos: {pre_open}"
        );
    }

    #[test]
    fn escapes_paragraph_with_sourcepos() {
        let html = render_markdown("A paragraph with <script>alert('x')</script> inline.\n");
        assert!(!html.contains("<script>"));
        assert!(html.contains("&lt;script&gt;"));
        assert!(html.contains("<p data-sourcepos=\"1:1-"));
    }

    #[test]
    fn annotates_each_code_block_in_order() {
        let source = "```\nplain\n```\n\nText.\n\n```js\nlet a = 1;\n```\n";
        let html = render_markdown(source);
        assert!(html.contains("<pre class=\"syntax-highlighting\" data-sourcepos=\"1:1-3:3\">"));
        assert!(html.contains("<pre class=\"syntax-highlighting\" data-sourcepos=\"7:1-9:3\">"));
    }
}
