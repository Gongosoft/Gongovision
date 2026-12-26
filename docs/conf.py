# https://www.sphinx-doc.org/en/master/usage/configuration.html
# https://shibuya.lepture.com/customisation

import re
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).parent / '_ext'))

project = 'gongo.tv'
author = 'Gongosoft'

extensions = [
    'bot_commands',
    'myst_parser',
    'sphinx_copybutton',
    'sphinx_design',
    'sphinx_sitemap',
    'sphinxcontrib.mermaid',
    'sphinxext.opengraph',
]
exclude_patterns = ['.*']
myst_enable_extensions = ['attrs_inline', 'colon_fence']
myst_heading_anchors = 3
myst_url_schemes = ['http', 'https', 'mailto', 'webcal']

# Gohu has no curly quotes
smartquotes = False

mermaid_height = 'auto'
mermaid_init_config = {
    'startOnLoad': False,
    'fontFamily': 'Gohu, sans-serif',
    'look': 'neo',
}

templates_path = ['_templates']
html_theme = 'shibuya'
html_title = 'Gongo Docs'
html_baseurl = 'https://docs.gongo.tv'
html_favicon = '_static/favicon.webp'
html_logo = '_static/logo.avif'
html_static_path = ['_static']
html_extra_path = ['_public']
html_css_files = ['custom.css']
html_copy_source = True
html_show_sphinx = False

ogp_site_url = html_baseurl
ogp_site_name = html_title
ogp_image = '_static/logo.avif'
ogp_image_alt = 'Gongo'

sitemap_url_scheme = '{link}'
sitemap_excludes = ['genindex/', 'search/']

linkcheck_timeout = 20
linkcheck_retries = 3

html_theme_options = {
    'accent_color': 'yellow',
    'color_mode': 'dark',
    'github_url': 'https://github.com/Gongosoft/Gongovision',
    'open_in_chatgpt': False,
    'open_in_claude': False,
    'nav_links': [
        {'title': 'Watch', 'url': 'https://gongo.tv/stream', 'external': True},
        {
            'title': 'Patreon',
            'url': 'https://patreon.com/GreatSphynx',
            'external': True,
        },
    ],
}


def use_relative_source_links(app, pagename, templatename, context, doctree):
    """The theme points "Copy page" at html_baseurl, which only works on the deployed site."""
    pathto = context['pathto']
    context['view_source_link'] = lambda filename: pathto(
        f'_sources/{filename}', resource=True
    )


def add_gongoizer_background(app, pagename, templatename, context, doctree):
    if pagename.startswith('gongoizer/'):
        app.add_css_file('gongoizer-background.css')
        app.add_js_file('gongoizer-background.js', loading_method='defer')


def add_emote_titles(app, pagename, templatename, context, doctree):
    """Shows an emote's name on hover, Sphinx drops the title from Markdown images."""
    if 'body' in context:
        context['body'] = re.sub(
            r'<img alt="([^"]+)" class="emote"', r'\g<0> title="\1"', context['body']
        )


def setup(app):
    app.connect('html-page-context', add_emote_titles)
    app.connect('html-page-context', add_gongoizer_background)
    app.connect('html-page-context', use_relative_source_links)
