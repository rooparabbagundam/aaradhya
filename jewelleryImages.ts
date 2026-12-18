import { Category, Product } from '../types';

// 12 Dedicated, Non-Repeating Category Studio Photography Assets
export const IMG_TEMPLE_JEWELLERY = '/src/assets/images/temple_lakshmi_haram_1797399622997.jpg';
export const IMG_GOLD_NECKLACES = '/src/assets/images/kasu_mango_mala_1797399640600.jpg';
export const IMG_HARAM = '/src/assets/images/cat_haram_peacock_1797403324222.jpg';
export const IMG_JHUMKAS = '/src/assets/images/jhumka_chandbali_earrings_1797399621177.jpg';
export const IMG_GOLD_EARRINGS = '/src/assets/images/cat_gold_earrings_1797403322175.jpg';
export const IMG_BANGLES = '/src/assets/images/cat_bangles_nakshi_1797403324042.jpg';
export const IMG_VADDANAM = '/src/assets/images/vaddanam_vanki_bangles_1797399638384.jpg';
export const IMG_RINGS = '/src/assets/images/cat_rings_temple_1797403325712.jpg';
export const IMG_PENDANTS = '/src/assets/images/cat_pendants_lakshmi_1797403321219.jpg';
export const IMG_BRIDAL_JEWELLERY = '/src/assets/images/hero_bridal_temple_suite_1797399623826.jpg';
export const IMG_ANTIQUE_JEWELLERY = '/src/assets/images/kundan_polki_bridal_choker_1797399627543.jpg';
export const IMG_CHAINS = '/src/assets/images/cat_chains_saradu_1797403324276.jpg';

const CATEGORY_IMAGE_BY_KEY: Record<string, string> = {
  'cat-temple-jewellery': IMG_TEMPLE_JEWELLERY,
  'temple jewellery': IMG_TEMPLE_JEWELLERY,
  'cat-gold-necklaces': IMG_GOLD_NECKLACES,
  'cat-kasu-mala': IMG_GOLD_NECKLACES,
  'cat-mango-mala': IMG_GOLD_NECKLACES,
  'cat-necklace-sets': IMG_GOLD_NECKLACES,
  'gold necklaces': IMG_GOLD_NECKLACES,
  'cat-haram': IMG_HARAM,
  'cat-long-haram-sets': IMG_HARAM,
  haram: IMG_HARAM,
  'cat-jhumkas': IMG_JHUMKAS,
  jhumkas: IMG_JHUMKAS,
  'cat-gold-earrings': IMG_GOLD_EARRINGS,
  'cat-chandbali-earrings': IMG_GOLD_EARRINGS,
  'gold earrings': IMG_GOLD_EARRINGS,
  'cat-bangles': IMG_BANGLES,
  'cat-traditional-bangles': IMG_BANGLES,
  bangles: IMG_BANGLES,
  'cat-vaddanam': IMG_VADDANAM,
  'cat-oddiyanam-vaddanam': IMG_VADDANAM,
  'cat-vanki': IMG_VADDANAM,
  vaddanam: IMG_VADDANAM,
  'cat-rings': IMG_RINGS,
  rings: IMG_RINGS,
  'cat-pendants': IMG_PENDANTS,
  'cat-lakshmi-jewellery': IMG_PENDANTS,
  pendants: IMG_PENDANTS,
  'cat-bridal-jewellery': IMG_BRIDAL_JEWELLERY,
  'cat-bridal-jewellery-sets': IMG_BRIDAL_JEWELLERY,
  'cat-nethi-chutti': IMG_BRIDAL_JEWELLERY,
  'cat-maang-tikka': IMG_BRIDAL_JEWELLERY,
  'bridal jewellery': IMG_BRIDAL_JEWELLERY,
  'cat-antique-jewellery': IMG_ANTIQUE_JEWELLERY,
  'cat-antique-gold': IMG_ANTIQUE_JEWELLERY,
  'cat-nakshi-jewellery': IMG_ANTIQUE_JEWELLERY,
  'cat-kundan-jewellery': IMG_ANTIQUE_JEWELLERY,
  'cat-polki-jewellery': IMG_ANTIQUE_JEWELLERY,
  'cat-kempu-jewellery': IMG_ANTIQUE_JEWELLERY,
  'antique jewellery': IMG_ANTIQUE_JEWELLERY,
  'cat-chains': IMG_CHAINS,
  'cat-traditional-chains': IMG_CHAINS,
  'cat-daily-wear': IMG_CHAINS,
  chains: IMG_CHAINS,
};

export function getCategorySpecificImage(categoryId?: string, categoryName?: string): string {
  const byId = categoryId ? CATEGORY_IMAGE_BY_KEY[categoryId.toLowerCase()] : undefined;
  if (byId) return byId;
  const byName = categoryName ? CATEGORY_IMAGE_BY_KEY[categoryName.toLowerCase()] : undefined;
  if (byName) return byName;

  const lower = (categoryName || categoryId || '').toLowerCase();
  if (lower.includes('ring')) return IMG_RINGS;
  if (lower.includes('pendant') || lower.includes('lakshmi')) return IMG_PENDANTS;
  if (lower.includes('chain') || lower.includes('saradu')) return IMG_CHAINS;
  if (lower.includes('bangle') || lower.includes('kada')) return IMG_BANGLES;
  if (lower.includes('jhumka')) return IMG_JHUMKAS;
  if (lower.includes('earring') || lower.includes('chandbali')) return IMG_GOLD_EARRINGS;
  if (lower.includes('vaddanam') || lower.includes('oddiyanam') || lower.includes('vanki')) return IMG_VADDANAM;
  if (lower.includes('haram')) return IMG_HARAM;
  if (lower.includes('bridal')) return IMG_BRIDAL_JEWELLERY;
  if (lower.includes('antique') || lower.includes('kundan') || lower.includes('polki')) return IMG_ANTIQUE_JEWELLERY;
  if (lower.includes('necklace') || lower.includes('mala')) return IMG_GOLD_NECKLACES;
  return IMG_TEMPLE_JEWELLERY;
}

export function resolveCategoryImageUrl(category: Pick<Category, 'id' | 'name' | 'imageUrl'>): string {
  if (
    category.imageUrl &&
    (category.imageUrl.includes('firebasestorage.googleapis.com') ||
      category.imageUrl.includes('storage.googleapis.com') ||
      category.imageUrl.startsWith('https://'))
  ) {
    return category.imageUrl;
  }
  return getCategorySpecificImage(category.id, category.name) || category.imageUrl;
}

export function resolveProductImageUrl(
  product: Pick<Product, 'id' | 'categoryId' | 'categoryName' | 'imageUrl'>
): string {
  if (
    product.imageUrl &&
    (product.imageUrl.includes('firebasestorage.googleapis.com') ||
      product.imageUrl.includes('storage.googleapis.com') ||
      product.imageUrl.startsWith('https://'))
  ) {
    return product.imageUrl;
  }
  return getCategorySpecificImage(product.categoryId, product.categoryName) || product.imageUrl;
}
