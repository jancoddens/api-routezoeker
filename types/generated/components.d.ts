import type { Schema, Struct } from '@strapi/strapi';

export interface GeneralLink extends Struct.ComponentSchema {
  collectionName: 'components_general_links';
  info: {
    displayName: 'link';
  };
  attributes: {
    anchor: Schema.Attribute.String;
    target: Schema.Attribute.Enumeration<['_blanc', '_self']> &
      Schema.Attribute.DefaultTo<'_self'>;
    url: Schema.Attribute.String;
  };
}

export interface GeneralSeo extends Struct.ComponentSchema {
  collectionName: 'components_general_seos';
  info: {
    displayName: 'seo';
    icon: 'check';
  };
  attributes: {
    canonical: Schema.Attribute.String;
    meta_description: Schema.Attribute.Text;
    meta_title: Schema.Attribute.Text;
    og_image: Schema.Attribute.Media<'images' | 'files' | 'videos' | 'audios'>;
    robots: Schema.Attribute.Enumeration<
      [
        'index, follow',
        'noindex, nofollow',
        'index, nofollow',
        'noindex, follow',
      ]
    >;
  };
}

export interface PageBlocksArticleGrid extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_article_grids';
  info: {
    displayName: 'article_grid';
    icon: 'apps';
  };
  attributes: {
    card: Schema.Attribute.Component<'page-blocks.cards', true>;
    heading_level: Schema.Attribute.Enumeration<
      ['default', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']
    > &
      Schema.Attribute.DefaultTo<'default'>;
    subtitle: Schema.Attribute.String;
    title: Schema.Attribute.String;
  };
}

export interface PageBlocksCards extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_cards';
  info: {
    displayName: 'cards';
  };
  attributes: {
    description: Schema.Attribute.Text;
    image: Schema.Attribute.Media<'images' | 'files' | 'videos' | 'audios'>;
    label: Schema.Attribute.String;
    link: Schema.Attribute.String;
    title: Schema.Attribute.String;
  };
}

export interface PageBlocksCarouselItem extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_carousel_items';
  info: {
    displayName: 'carousel_item';
  };
  attributes: {
    image: Schema.Attribute.Media<'images' | 'files' | 'videos' | 'audios'>;
    link: Schema.Attribute.String;
    subtitle: Schema.Attribute.String;
    title: Schema.Attribute.String;
  };
}

export interface PageBlocksCtaBox extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_cta_boxes';
  info: {
    description: 'Gekleurd kader met titel, tekst en knoppen';
    displayName: 'cta_box';
  };
  attributes: {
    buttons: Schema.Attribute.Component<'page-blocks.cta-button', true>;
    content: Schema.Attribute.Blocks;
    title: Schema.Attribute.String;
  };
}

export interface PageBlocksCtaButton extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_cta_buttons';
  info: {
    description: 'Knop met tekst en link; vink affiliate aan voor winkellinks';
    displayName: 'cta_button';
  };
  attributes: {
    affiliate: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    label: Schema.Attribute.String & Schema.Attribute.Required;
    url: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface PageBlocksFaq extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_faqs';
  info: {
    displayName: 'faq';
    icon: 'question';
  };
  attributes: {
    heading_level: Schema.Attribute.Enumeration<
      ['default', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']
    > &
      Schema.Attribute.DefaultTo<'default'>;
    items: Schema.Attribute.Component<'page-blocks.faq-item', true>;
    title: Schema.Attribute.String &
      Schema.Attribute.DefaultTo<'Veelgestelde vragen'>;
  };
}

export interface PageBlocksFaqItem extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_faq_items';
  info: {
    displayName: 'faq_item';
    icon: 'question';
  };
  attributes: {
    answer: Schema.Attribute.Blocks & Schema.Attribute.Required;
    question: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface PageBlocksHeroBanner extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_hero_banners';
  info: {
    displayName: 'hero_banner';
    icon: 'gate';
  };
  attributes: {
    align: Schema.Attribute.Enumeration<['left', 'center', 'right']> &
      Schema.Attribute.DefaultTo<'center'>;
    background_image: Schema.Attribute.Media<
      'images' | 'files' | 'videos' | 'audios'
    >;
    button_label: Schema.Attribute.String;
    button_link: Schema.Attribute.String;
    eyebrow: Schema.Attribute.String;
    heading_level: Schema.Attribute.Enumeration<
      ['default', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']
    > &
      Schema.Attribute.DefaultTo<'default'>;
    subtitle: Schema.Attribute.String;
    title: Schema.Attribute.String;
  };
}

export interface PageBlocksHighlightItem extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_highlight_items';
  info: {
    displayName: 'highlight_item';
    icon: 'picture';
  };
  attributes: {
    image: Schema.Attribute.Media<'images'>;
    routes: Schema.Attribute.Relation<'oneToMany', 'api::route.route'>;
    text: Schema.Attribute.Text;
    title: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface PageBlocksHighlights extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_highlights';
  info: {
    description: 'Kaartjes met bezienswaardigheden of themaroutes, elk met foto, korte tekst en de routes die er langs gaan';
    displayName: 'highlights';
    icon: 'star';
  };
  attributes: {
    anchor: Schema.Attribute.String;
    heading_level: Schema.Attribute.Enumeration<
      ['default', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']
    > &
      Schema.Attribute.DefaultTo<'default'>;
    highlight_items: Schema.Attribute.Component<
      'page-blocks.highlight-item',
      true
    >;
    intro: Schema.Attribute.Text;
    layout: Schema.Attribute.Enumeration<['featured', 'rows']> &
      Schema.Attribute.DefaultTo<'featured'>;
    title: Schema.Attribute.String;
  };
}

export interface PageBlocksImageCarousel extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_image_carousels';
  info: {
    displayName: 'image_carousel';
  };
  attributes: {
    item: Schema.Attribute.Component<'page-blocks.carousel-item', true>;
    subtitle: Schema.Attribute.String;
    title: Schema.Attribute.String;
  };
}

export interface PageBlocksImageGallery extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_image_galleries';
  info: {
    displayName: 'image_gallery';
    icon: 'landscape';
  };
  attributes: {
    button_label: Schema.Attribute.String &
      Schema.Attribute.DefaultTo<"Toon alle foto's">;
    images: Schema.Attribute.Media<
      'images' | 'files' | 'videos' | 'audios',
      true
    >;
    layout: Schema.Attribute.Enumeration<['grid', 'masonry', 'hero']>;
    show_button: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>;
  };
}

export interface PageBlocksImageText extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_image_texts';
  info: {
    displayName: 'image_text';
  };
  attributes: {
    button_label: Schema.Attribute.String;
    button_link: Schema.Attribute.String;
    content: Schema.Attribute.Blocks;
    eyebrow: Schema.Attribute.String;
    heading_level: Schema.Attribute.Enumeration<
      ['default', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']
    > &
      Schema.Attribute.DefaultTo<'default'>;
    image: Schema.Attribute.Media<'images' | 'files' | 'videos' | 'audios'>;
    image_position: Schema.Attribute.Enumeration<['left', 'right']> &
      Schema.Attribute.DefaultTo<'right'>;
    image_secondary: Schema.Attribute.Media<'images' | 'files'>;
    image_width: Schema.Attribute.Enumeration<
      ['A 3/12', 'B 4/12', 'C 6/12', 'D 8/12', 'E 9/12']
    > &
      Schema.Attribute.DefaultTo<'C 6/12'>;
    title: Schema.Attribute.String;
  };
}

export interface PageBlocksLinkCard extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_link_card_items';
  info: {
    description: 'Fotokaart met titel en link';
    displayName: 'link_card';
  };
  attributes: {
    image: Schema.Attribute.Media<'images'>;
    text: Schema.Attribute.String;
    title: Schema.Attribute.String & Schema.Attribute.Required;
    url: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface PageBlocksLinkCards extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_link_cards';
  info: {
    description: "Rij fotokaarten met een link (bv. naar routes of pagina's op Routezoeker)";
    displayName: 'link_cards';
  };
  attributes: {
    link_items: Schema.Attribute.Component<'page-blocks.link-card', true>;
    title: Schema.Attribute.String;
  };
}

export interface PageBlocksList extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_lists';
  info: {
    displayName: 'list';
    icon: 'bulletList';
  };
  attributes: {
    active: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>;
    heading_level: Schema.Attribute.Enumeration<
      ['default', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']
    > &
      Schema.Attribute.DefaultTo<'default'>;
    type: Schema.Attribute.Enumeration<['list', 'map', 'ol']> &
      Schema.Attribute.DefaultTo<'list'>;
  };
}

export interface PageBlocksNewsletterBox extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_newsletter_boxes';
  info: {
    description: 'Donker inschrijfblok voor de nieuwsbrief';
    displayName: 'newsletter_box';
  };
  attributes: {
    button_label: Schema.Attribute.String &
      Schema.Attribute.DefaultTo<'Schrijf me in'>;
    text: Schema.Attribute.Text;
    title: Schema.Attribute.String &
      Schema.Attribute.DefaultTo<'Elke maand nieuwe routes in je mailbox'>;
  };
}

export interface PageBlocksNodePlanner extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_node_planners';
  info: {
    description: 'Promoblok voor de knooppuntenplanner (zelfde blok als op de homepagina)';
    displayName: 'node_planner';
  };
  attributes: {
    mode: Schema.Attribute.Enumeration<['beide', 'wandelen', 'fietsen']> &
      Schema.Attribute.DefaultTo<'beide'>;
    text: Schema.Attribute.Text;
    title: Schema.Attribute.String;
  };
}

export interface PageBlocksPartner extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_partners';
  info: {
    displayName: 'partner';
  };
  attributes: {
    heading_level: Schema.Attribute.Enumeration<
      ['default', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']
    > &
      Schema.Attribute.DefaultTo<'default'>;
    subtitle: Schema.Attribute.String;
    title: Schema.Attribute.String;
    type: Schema.Attribute.Enumeration<
      ['List full', 'List location', 'Carousel']
    >;
    universe: Schema.Attribute.Enumeration<['All', 'Logie', 'Horeca']> &
      Schema.Attribute.DefaultTo<'All'>;
  };
}

export interface PageBlocksPhotoCarousel extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_photo_carousels';
  info: {
    description: 'Fotocarrousel voor blogs. Bijschrift = caption van de foto in de Media Library.';
    displayName: 'photo_carousel';
  };
  attributes: {
    images: Schema.Attribute.Media<'images', true>;
    title: Schema.Attribute.String;
  };
}

export interface PageBlocksProductCard extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_product_cards';
  info: {
    description: 'Productkaart met foto, prijs en knop naar de merkwebsite';
    displayName: 'product_card';
  };
  attributes: {
    brand: Schema.Attribute.String;
    button_label: Schema.Attribute.String &
      Schema.Attribute.DefaultTo<'Bekijk bij het merk'>;
    description: Schema.Attribute.Text;
    image: Schema.Attribute.Media<'images'>;
    in_collaboration: Schema.Attribute.Boolean &
      Schema.Attribute.DefaultTo<false>;
    name: Schema.Attribute.String & Schema.Attribute.Required;
    price: Schema.Attribute.String;
    url: Schema.Attribute.String;
  };
}

export interface PageBlocksProductList extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_product_lists';
  info: {
    description: 'Toplijst met producten (bv. boeken): filterknoppen, toptips, vergelijkingstabel, genummerde kaarten en eervolle vermeldingen';
    displayName: 'product_list';
  };
  attributes: {
    filter_label: Schema.Attribute.String &
      Schema.Attribute.DefaultTo<'Ik zoek\u2026'>;
    intro: Schema.Attribute.Text;
    mentions_title: Schema.Attribute.String &
      Schema.Attribute.DefaultTo<'Nog meer tips'>;
    newsletter_after: Schema.Attribute.Integer;
    newsletter_text: Schema.Attribute.Text;
    newsletter_title: Schema.Attribute.String;
    picks_note: Schema.Attribute.String;
    picks_title: Schema.Attribute.String;
    products: Schema.Attribute.Component<'page-blocks.product-list-item', true>;
    shop_name: Schema.Attribute.String & Schema.Attribute.DefaultTo<'bol'>;
    show_filters: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>;
    show_table: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>;
    table_for_label: Schema.Attribute.String &
      Schema.Attribute.DefaultTo<'Ideaal voor'>;
    table_name_label: Schema.Attribute.String &
      Schema.Attribute.DefaultTo<'Product'>;
    table_title: Schema.Attribute.String &
      Schema.Attribute.DefaultTo<'Snel kiezen'>;
    table_type_label: Schema.Attribute.String &
      Schema.Attribute.DefaultTo<'Soort'>;
    title: Schema.Attribute.String &
      Schema.Attribute.DefaultTo<'Onze toplijst'>;
  };
}

export interface PageBlocksProductListItem extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_product_list_items';
  info: {
    description: 'E\u00E9n product in een toplijst';
    displayName: 'product_list_item';
  };
  attributes: {
    badge: Schema.Attribute.String;
    button_label: Schema.Attribute.String;
    category: Schema.Attribute.String;
    description: Schema.Attribute.Text;
    filters: Schema.Attribute.Text;
    for_who: Schema.Attribute.Text;
    highlight: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    ideal_for: Schema.Attribute.String;
    image: Schema.Attribute.Media<'images'>;
    is_mention: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    is_pick: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    link_label: Schema.Attribute.String;
    link_url: Schema.Attribute.String;
    name: Schema.Attribute.String & Schema.Attribute.Required;
    name_suffix: Schema.Attribute.String;
    pick_label: Schema.Attribute.String;
    pick_text: Schema.Attribute.Text;
    shop_name: Schema.Attribute.String;
    shop_name_alt: Schema.Attribute.String;
    short_name: Schema.Attribute.String;
    tags: Schema.Attribute.Text;
    url: Schema.Attribute.String;
    url_alt: Schema.Attribute.String;
  };
}

export interface PageBlocksProsCons extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_pros_cons';
  info: {
    description: 'Plus- en minpunten naast elkaar. E\u00E9n punt per regel.';
    displayName: 'pros_cons';
  };
  attributes: {
    cons: Schema.Attribute.Text;
    cons_title: Schema.Attribute.String &
      Schema.Attribute.DefaultTo<'Minpunten'>;
    pros: Schema.Attribute.Text;
    pros_title: Schema.Attribute.String &
      Schema.Attribute.DefaultTo<'Pluspunten'>;
    title: Schema.Attribute.String;
  };
}

export interface PageBlocksQuote extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_quotes';
  info: {
    displayName: 'quote';
  };
  attributes: {
    author: Schema.Attribute.String;
    text: Schema.Attribute.String;
  };
}

export interface PageBlocksRegionSlider extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_region_sliders';
  info: {
    displayName: 'region_slider';
  };
  attributes: {
    button_label: Schema.Attribute.String;
    button_link: Schema.Attribute.String;
    regions: Schema.Attribute.Relation<'oneToMany', 'api::region.region'>;
    source: Schema.Attribute.Enumeration<['province', 'country', 'manual']> &
      Schema.Attribute.DefaultTo<'province'>;
    subtitle: Schema.Attribute.String;
    title: Schema.Attribute.String;
  };
}

export interface PageBlocksRouteBlock extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_route_blocks';
  info: {
    description: 'Koppeling naar een route op Routezoeker, met kaart en afstand';
    displayName: 'route_block';
  };
  attributes: {
    button_label: Schema.Attribute.String &
      Schema.Attribute.DefaultTo<'Bekijk de route'>;
    route: Schema.Attribute.Relation<'oneToOne', 'api::route.route'>;
    show_map: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>;
    title: Schema.Attribute.String;
  };
}

export interface PageBlocksSearch extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_searches';
  info: {
    displayName: 'search';
  };
  attributes: {
    heading_level: Schema.Attribute.Enumeration<
      ['default', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']
    > &
      Schema.Attribute.DefaultTo<'default'>;
    subtitle: Schema.Attribute.String;
    text_button: Schema.Attribute.String;
    text_search: Schema.Attribute.String;
    themes: Schema.Attribute.Relation<'oneToMany', 'api::theme.theme'>;
    title: Schema.Attribute.String;
  };
}

export interface PageBlocksSpecRow extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_spec_rows';
  info: {
    displayName: 'spec_row';
  };
  attributes: {
    icon: Schema.Attribute.Enumeration<
      [
        'geen',
        'afstand',
        'duur',
        'hoogte',
        'gewicht',
        'batterij',
        'motor',
        'bereik',
        'versnellingen',
        'remmen',
        'banden',
        'frame',
        'maat',
        'materiaal',
        'prijs',
        'garantie',
        'kleur',
        'waterdicht',
        'seizoen',
        'persoon',
      ]
    > &
      Schema.Attribute.DefaultTo<'geen'>;
    label: Schema.Attribute.String & Schema.Attribute.Required;
    value: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface PageBlocksSpecTable extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_spec_tables';
  info: {
    description: 'Specificatietabel: label, waarde en optioneel icoon';
    displayName: 'spec_table';
  };
  attributes: {
    layout: Schema.Attribute.Enumeration<['tabel', 'kaarten']> &
      Schema.Attribute.DefaultTo<'tabel'>;
    rows: Schema.Attribute.Component<'page-blocks.spec-row', true>;
    title: Schema.Attribute.String &
      Schema.Attribute.DefaultTo<'Specificaties'>;
  };
}

export interface PageBlocksTextSection extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_text_sections';
  info: {
    displayName: 'text_section';
    icon: 'bulletList';
  };
  attributes: {
    content: Schema.Attribute.Blocks;
    heading_level: Schema.Attribute.Enumeration<
      ['default', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']
    > &
      Schema.Attribute.DefaultTo<'default'>;
    layout: Schema.Attribute.Enumeration<['default', 'steps']> &
      Schema.Attribute.DefaultTo<'default'>;
    max_width: Schema.Attribute.Enumeration<
      ['default', 'narrow', 'wide', 'full']
    > &
      Schema.Attribute.DefaultTo<'default'>;
    title: Schema.Attribute.String;
  };
}

export interface PageBlocksUps extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_ups';
  info: {
    displayName: 'usp';
  };
  attributes: {
    icon: Schema.Attribute.Media<
      'images' | 'files' | 'videos' | 'audios',
      true
    >;
    text: Schema.Attribute.String;
  };
}

export interface PageBlocksUspList extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_usp_lists';
  info: {
    displayName: 'usp_list';
  };
  attributes: {
    sub_title: Schema.Attribute.String;
    title: Schema.Attribute.String;
    usp: Schema.Attribute.Component<'page-blocks.ups', true>;
  };
}

export interface PageBlocksVerdict extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_verdicts';
  info: {
    description: 'Score per criterium en eindscore. Leeg eindcijfer = gemiddelde.';
    displayName: 'verdict';
  };
  attributes: {
    criteria: Schema.Attribute.Component<'page-blocks.verdict-criterion', true>;
    final_score: Schema.Attribute.Decimal &
      Schema.Attribute.SetMinMax<
        {
          min: 0;
        },
        number
      >;
    max_score: Schema.Attribute.Integer &
      Schema.Attribute.SetMinMax<
        {
          min: 1;
        },
        number
      > &
      Schema.Attribute.DefaultTo<10>;
    summary: Schema.Attribute.Text;
    title: Schema.Attribute.String & Schema.Attribute.DefaultTo<'Ons oordeel'>;
  };
}

export interface PageBlocksVerdictCriterion extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_verdict_criteria';
  info: {
    displayName: 'verdict_criterion';
  };
  attributes: {
    label: Schema.Attribute.String & Schema.Attribute.Required;
    score: Schema.Attribute.Decimal &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMax<
        {
          min: 0;
        },
        number
      >;
  };
}

export interface PageBlocksVideoEmbed extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_video_embeds';
  info: {
    displayName: 'video_embed';
    icon: 'play';
  };
  attributes: {
    caption: Schema.Attribute.String;
    heading_level: Schema.Attribute.Enumeration<
      ['default', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']
    > &
      Schema.Attribute.DefaultTo<'default'>;
    title: Schema.Attribute.String;
    youtube_url: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface PageBlocksWinnersRow extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_winners_rows';
  info: {
    displayName: 'winners_row';
  };
  attributes: {
    country: Schema.Attribute.String;
    length: Schema.Attribute.String;
    link_label: Schema.Attribute.String;
    link_url: Schema.Attribute.String;
    link2_label: Schema.Attribute.String;
    link2_url: Schema.Attribute.String;
    name: Schema.Attribute.String & Schema.Attribute.Required;
    subtitle: Schema.Attribute.String;
    year: Schema.Attribute.Integer & Schema.Attribute.Required;
  };
}

export interface PageBlocksWinnersTable extends Struct.ComponentSchema {
  collectionName: 'components_page_blocks_winners_tables';
  info: {
    description: 'Tabel met winnaars per jaar (bv. Wandelroute van het Jaar), met links naar de route op Routezoeker';
    displayName: 'winners_table';
  };
  attributes: {
    empty_link_label: Schema.Attribute.String &
      Schema.Attribute.DefaultTo<'Binnenkort'>;
    intro: Schema.Attribute.Text;
    rows: Schema.Attribute.Component<'page-blocks.winners-row', true>;
    title: Schema.Attribute.String;
  };
}

export interface PartnerOpeningHours extends Struct.ComponentSchema {
  collectionName: 'components_partner_opening_hours';
  info: {
    description: 'E\u00E9n rij per dag (twee rijen voor een middagpauze). Dagen zonder rij = gesloten.';
    displayName: 'Openingsuren';
  };
  attributes: {
    closes: Schema.Attribute.Time;
    day: Schema.Attribute.Enumeration<
      [
        'Maandag',
        'Dinsdag',
        'Woensdag',
        'Donderdag',
        'Vrijdag',
        'Zaterdag',
        'Zondag',
      ]
    > &
      Schema.Attribute.Required;
    opens: Schema.Attribute.Time;
  };
}

export interface RouteRouteEndLocation extends Struct.ComponentSchema {
  collectionName: 'components_route_route_end_locations';
  info: {
    displayName: 'route_end_location';
  };
  attributes: {
    address: Schema.Attribute.Component<'shared.address', false>;
    description: Schema.Attribute.Text;
    name: Schema.Attribute.String;
  };
}

export interface RouteRouteMarkings extends Struct.ComponentSchema {
  collectionName: 'components_route_route_markings';
  info: {
    displayName: 'route_markings';
  };
  attributes: {
    color: Schema.Attribute.String;
    description: Schema.Attribute.Text;
    image: Schema.Attribute.Media<'images' | 'files' | 'videos' | 'audios'>;
    marking_type: Schema.Attribute.Enumeration<
      ['symbol', 'knooppunten', 'numbers', 'paint_marks', 'mixed']
    >;
    name: Schema.Attribute.String;
  };
}

export interface RouteRouteNodes extends Struct.ComponentSchema {
  collectionName: 'components_route_route_nodes';
  info: {
    displayName: 'route_nodes';
  };
  attributes: {
    cumulative_distance_km: Schema.Attribute.Decimal;
    label: Schema.Attribute.String;
    latitude: Schema.Attribute.Decimal;
    longitude: Schema.Attribute.Decimal;
    node_number: Schema.Attribute.String;
    order: Schema.Attribute.Integer;
    segment_distance_km: Schema.Attribute.Decimal;
  };
}

export interface RouteRouteParkingLocation extends Struct.ComponentSchema {
  collectionName: 'components_route_route_parking_locations';
  info: {
    displayName: 'Route Parking Location';
  };
  attributes: {
    address: Schema.Attribute.Component<'shared.address', false>;
    description: Schema.Attribute.Text;
    name: Schema.Attribute.String;
  };
}

export interface RouteRouteStartLocation extends Struct.ComponentSchema {
  collectionName: 'components_route_route_start_locations';
  info: {
    displayName: 'route_start_location';
  };
  attributes: {
    address: Schema.Attribute.Component<'shared.address', false>;
    description: Schema.Attribute.Text;
    distance_km: Schema.Attribute.Decimal;
    duration_minutes: Schema.Attribute.Integer;
    elevation_gain: Schema.Attribute.Integer;
    elevation_loss: Schema.Attribute.Integer;
    elevation_profile: Schema.Attribute.JSON;
    gpx_file: Schema.Attribute.Media;
    name: Schema.Attribute.String;
    read_out_gpx: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    route_geometry: Schema.Attribute.JSON;
    surface_percentage_hard: Schema.Attribute.Integer;
  };
}

export interface RouteRouteWaypoints extends Struct.ComponentSchema {
  collectionName: 'components_route_route_waypoints';
  info: {
    displayName: 'route_waypoints';
  };
  attributes: {
    description: Schema.Attribute.Blocks;
    gallery: Schema.Attribute.Media<
      'images' | 'files' | 'videos' | 'audios',
      true
    >;
    image: Schema.Attribute.Media<'images' | 'files' | 'videos' | 'audios'>;
    latitude: Schema.Attribute.Decimal;
    longitude: Schema.Attribute.Decimal;
    title: Schema.Attribute.String;
    waypoint_type: Schema.Attribute.Enumeration<
      [
        'viewpoint',
        'nature',
        'waterfall',
        'castle',
        'cafe',
        'restaurant',
        'parking',
        'info',
        'landmark',
        'picnic',
      ]
    >;
  };
}

export interface SharedAddress extends Struct.ComponentSchema {
  collectionName: 'components_shared_addresses';
  info: {
    displayName: 'address';
  };
  attributes: {
    city: Schema.Attribute.Relation<'oneToOne', 'api::city.city'>;
    country: Schema.Attribute.Relation<'oneToOne', 'api::country.country'>;
    house_number: Schema.Attribute.String;
    latitude: Schema.Attribute.Decimal;
    longitude: Schema.Attribute.Decimal;
    postal_code: Schema.Attribute.String;
    province: Schema.Attribute.Relation<'oneToOne', 'api::province.province'>;
    region: Schema.Attribute.Relation<'oneToOne', 'api::region.region'>;
    street: Schema.Attribute.String;
  };
}

export interface TrainingSession extends Struct.ComponentSchema {
  collectionName: 'components_training_sessions';
  info: {
    description: 'E\u00E9n training: dag, soort en afstand in km';
    displayName: 'Training';
  };
  attributes: {
    day: Schema.Attribute.Enumeration<
      ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo']
    > &
      Schema.Attribute.Required;
    kind: Schema.Attribute.Enumeration<
      ['kort', 'tempo', 'heuvel', 'lang', 'doel']
    > &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'kort'>;
    km: Schema.Attribute.Decimal & Schema.Attribute.Required;
  };
}

export interface TrainingWeek extends Struct.ComponentSchema {
  collectionName: 'components_training_weeks';
  info: {
    description: 'E\u00E9n week van een trainingsschema';
    displayName: 'Trainingsweek';
  };
  attributes: {
    note: Schema.Attribute.String;
    rest: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    sessions: Schema.Attribute.Component<'training.session', true>;
  };
}

declare module '@strapi/strapi' {
  export namespace Public {
    export interface ComponentSchemas {
      'general.link': GeneralLink;
      'general.seo': GeneralSeo;
      'page-blocks.article-grid': PageBlocksArticleGrid;
      'page-blocks.cards': PageBlocksCards;
      'page-blocks.carousel-item': PageBlocksCarouselItem;
      'page-blocks.cta-box': PageBlocksCtaBox;
      'page-blocks.cta-button': PageBlocksCtaButton;
      'page-blocks.faq': PageBlocksFaq;
      'page-blocks.faq-item': PageBlocksFaqItem;
      'page-blocks.hero-banner': PageBlocksHeroBanner;
      'page-blocks.highlight-item': PageBlocksHighlightItem;
      'page-blocks.highlights': PageBlocksHighlights;
      'page-blocks.image-carousel': PageBlocksImageCarousel;
      'page-blocks.image-gallery': PageBlocksImageGallery;
      'page-blocks.image-text': PageBlocksImageText;
      'page-blocks.link-card': PageBlocksLinkCard;
      'page-blocks.link-cards': PageBlocksLinkCards;
      'page-blocks.list': PageBlocksList;
      'page-blocks.newsletter-box': PageBlocksNewsletterBox;
      'page-blocks.node-planner': PageBlocksNodePlanner;
      'page-blocks.partner': PageBlocksPartner;
      'page-blocks.photo-carousel': PageBlocksPhotoCarousel;
      'page-blocks.product-card': PageBlocksProductCard;
      'page-blocks.product-list': PageBlocksProductList;
      'page-blocks.product-list-item': PageBlocksProductListItem;
      'page-blocks.pros-cons': PageBlocksProsCons;
      'page-blocks.quote': PageBlocksQuote;
      'page-blocks.region-slider': PageBlocksRegionSlider;
      'page-blocks.route-block': PageBlocksRouteBlock;
      'page-blocks.search': PageBlocksSearch;
      'page-blocks.spec-row': PageBlocksSpecRow;
      'page-blocks.spec-table': PageBlocksSpecTable;
      'page-blocks.text-section': PageBlocksTextSection;
      'page-blocks.ups': PageBlocksUps;
      'page-blocks.usp-list': PageBlocksUspList;
      'page-blocks.verdict': PageBlocksVerdict;
      'page-blocks.verdict-criterion': PageBlocksVerdictCriterion;
      'page-blocks.video-embed': PageBlocksVideoEmbed;
      'page-blocks.winners-row': PageBlocksWinnersRow;
      'page-blocks.winners-table': PageBlocksWinnersTable;
      'partner.opening-hours': PartnerOpeningHours;
      'route.route-end-location': RouteRouteEndLocation;
      'route.route-markings': RouteRouteMarkings;
      'route.route-nodes': RouteRouteNodes;
      'route.route-parking-location': RouteRouteParkingLocation;
      'route.route-start-location': RouteRouteStartLocation;
      'route.route-waypoints': RouteRouteWaypoints;
      'shared.address': SharedAddress;
      'training.session': TrainingSession;
      'training.week': TrainingWeek;
    }
  }
}
