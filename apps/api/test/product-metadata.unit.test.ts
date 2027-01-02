import { describe, expect, it } from 'vitest';
import { extractPrice, extractProduct } from '../dist/prices/extract';

describe('public metadata extraction', () => {
  it('follows only local graph references and selects the page product over recommendations', () => {
    const graph = {'@graph': [
      {'@type':'Product', name:'Accessory', offers:{price:12, priceCurrency:'USD'}},
      {'@type':'WebPage', mainEntity:{'@id':'#camera'}},
      {'@id':'#camera','@type':'https://schema.org/Product', name:'Camera', offers:{'@id':'#offer'},image:{'@id':'#photo'}},
      {'@id':'#offer','@type':'Offer',priceSpecification:{'@id':'#price'}},
      {'@id':'#price','@type':'UnitPriceSpecification',price:'249.95',priceCurrency:'CAD'},
      {'@id':'#photo','@type':'ImageObject',contentUrl:'https://cdn.test/camera.png'},
    ]};
    expect(extractProduct('<script type="application/ld+json">'+JSON.stringify(graph)+'</script>', 'https://shop.test/camera')).toMatchObject({title:'Camera',priceCents:24995,currency:'CAD',imageUrl:'https://cdn.test/camera.png'});
  });
  it('reads explicit microdata but never guesses an unmarked price', () => {
    expect(extractPrice('<span itemprop="price">49.<b>95</b></span><meta itemprop="priceCurrency" content="USD">')).toEqual({priceCents:4995,currency:'USD'});
    expect(extractPrice('<data itemprop="price" value="15.50">15 dollars</data><meta itemprop="priceCurrency" content="USD">')).toEqual({priceCents:1550,currency:'USD'});
    expect(extractPrice('<p>$49.95</p><meta itemprop="priceCurrency" content="USD">')).toBeNull();
    expect(extractPrice('<span itemprop="price">49.95</span><p>$99 USD</p>')).toBeNull();
  });
  it.each([['$', 'USD'], ['€', 'EUR'], ['£', 'GBP'], ['¥', 'JPY']])('reads a price that starts with %s', (sign, currency) => {
    expect(extractPrice(`<meta itemprop="price" content="${sign}12.50"><meta itemprop="priceCurrency" content="${currency}">`)).toEqual({priceCents:1250,currency});
  });
});
