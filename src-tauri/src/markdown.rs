use comrak::plugins::syntect::SyntectAdapterBuilder;
use comrak::{
    markdown_to_html_with_plugins, ExtensionOptions, Options, ParseOptions, Plugins, RenderOptions,
    RenderPlugins,
};

/// Render Markdown source into safe, classed HTML.
///
/// Raw HTML is escaped (not passed through). Code fences are highlighted with
/// syntect using CSS classes only (no inline colors) so the frontend can apply
/// the MarkFlow monochrome palette.
pub fn render_markdown(source: &str) -> String {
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

    let options = Options {
        extension,
        parse,
        render,
    };

    // Class-based output: emit `<pre class="syntax-highlighting">` with token
    // classes only (no inline colors) so the frontend applies the MarkFlow
    // monochrome palette.
    let adapter = SyntectAdapterBuilder::new().css().build();

    let mut render_plugins = RenderPlugins::default();
    render_plugins.codefence_syntax_highlighter = Some(&adapter);

    let plugins = Plugins {
        render: render_plugins,
    };

    markdown_to_html_with_plugins(source, &options, &plugins)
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
}
