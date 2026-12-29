/**
 * us_transit.mjs 테스트.
 * TESTING.md §9-A.3 인벤토리.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

import refreshUsTransit, {
  parseFareHtml,
  parseSfmtaFareHtml,
  parseMtaFareHtml,
  parseLaMetroFareHtml,
  parseKingCountyFareHtml,
  parseCapMetroFareHtml,
  parseDartFareHtml,
  parseCtaFareHtml,
  parseMartaFareHtml,
  parseWmataFareHtml,
  parseMtsFareHtml,
  monthlyFromSevenDayCap,
  CITY_CONFIGS,
  SOURCE,
} from '../us_transit.mjs';
import type { RefreshChange } from './_test-types';

let originalDataDir: string | undefined;
let testDir: string;

beforeEach(() => {
  testDir = path.join(
    os.tmpdir(),
    `test-us-transit-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  fs.mkdirSync(path.join(testDir, 'cities'), { recursive: true });

  originalDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = path.join(testDir, 'cities');
});

afterEach(() => {
  if (testDir && testDir.includes('test-us-transit-')) {
    fs.rmSync(testDir, { recursive: true, force: true });
  }
  process.env.DATA_DIR = originalDataDir;
  jest.restoreAllMocks();
});

const VALID_FARE_HTML = `
<html>
<body>
  <h2>Fares</h2>
  <p>Base fare: $2.90 per ride</p>
  <p>30-Day Unlimited Pass: $132.00</p>
</body>
</html>
`;

// CapMetro 요금 페이지(https://www.capmetro.org/fare/general-fares-overview/fares, 2026-12-17) 구조를 본뜬 픽스처.
// 요금 종류마다 <h3> 제목 칸 + "Time Frame | Price" 표 칸이 한 줄(row)에 놓인다.
type CapMetroRow = [label: string, price: string];

function capMetroSection(heading: string, rows: CapMetroRow[]): string {
  const body = rows.map(([label, price]) => `<tr><td>${label}</td><td>${price}</td></tr>`).join('');
  return `
<div class="row mb-xl" data-sf-element="Row">
  <div class="sf_colsIn col-lg-7"><div class="cta cta--standard mb-0 "><div class="cta--standard__content mb-md">
    <h3>${heading}</h3>
    <div><strong>"Local" applies to CapMetro <a href="https://capmetro.org/bus">Bus,</a> Rapid, UT Shuttle and Pickup.</strong></div>
  </div></div></div>
  <div class="sf_colsIn col-lg-5"><div class="fares--summary w-100"><table class="k-table table"><thead><tr><th>Time Frame</th><th>Price</th></tr></thead><tbody>${body}</tbody></table></div></div>
</div>`;
}

function capMetroLocal(single = '$1.25', month = '$41.25'): string {
  return capMetroSection('Local Fares', [
    ['Single Ride ', single],
    ['Per Service Day (4 a.m. to 3:59 a.m.)', '$2.50'],
    ['Per Calendar Month', month],
    ['Pickup Ride', single],
  ]);
}

// 같은 표 구조의 다른 요금 — 어느 것도 일반 Local 요금으로 읽으면 안 된다.
const CAPMETRO_OTHER_FARES = [
  capMetroSection('Commuter Fares', [
    ['Single Ride', '$3.50'],
    ['Per Service Day (4 a.m. to 3:59 a.m.)', '$7.00'],
    ['Per Calendar Month', '$96.25'],
  ]),
  capMetroSection('Reduced Local Fares', [
    ['Single Ride, Reduced&nbsp;', '$0.60'],
    ['Per Service Day (4 a.m. to 3:59 a.m.), Reduced', '$1.25'],
    ['Per Calendar Month, Reduced', '$20.60'],
  ]),
  // Equifare 는 행 이름이 일반 요금과 같다 — 제목으로만 걸러진다.
  capMetroSection('Equifare Local Fares', [
    ['Single Ride', '$1.00'],
    ['Per Service Day (4 a.m. to 3:59 a.m.)&nbsp;', '$2.00'],
    ['Per Calendar Month', '$33.00'],
  ]),
].join('');

function capMetroPage(...sections: string[]): string {
  return `<html><body><h3>Plan your trip with Transit app.</h3><p>Fares are increasing on January 10, 2027.</p>${sections.join('')}</body></html>`;
}

const CAPMETRO_FARE_HTML = capMetroPage(capMetroLocal(), CAPMETRO_OTHER_FARES);

// DART 비용 계산기 페이지(https://www.dart.org/fare/general-fares-and-overview/fares/cost-calculator, 2026-12-17) 발췌.
function dartPage(calculator = '$126.00', fareInfo = '$126'): string {
  return `<html><body>
<div class="row"><div class="col-12">
  <p class="text-size-Small">Your Monthly Cost of driving</p><h3 id="costOfDriving" class="pb-4 font-weight-bold"></h3>
</div></div>
<div class="row"><div class="col-12">
  <p class="text-size-Small">Cost of a DART Local Monthly Pass:</p>
  <h3 class="pb-4 font-weight-bold">${calculator}</h3>
</div></div>
<h2><strong>Fare Information</strong></h2>
<ol class="list-widget">
  <li>
    A ${fareInfo} Local Monthly Pass includes all DART buses, DART Rail, GoLink and service on the Trinity Railway Express (TRE).
  </li>
  <li>
    A $192 Regional Monthly Pass or a $1,920 Regional Annual Pass includes all DART buses, DART Rail, GoLink, all TRE service plus Trinity Metro.
  </li>
</ol>
<p>Fuel costs were based on average prices for the 12 months ending May 31, 2019, of $2.679 per gallon.</p>
</body></html>`;
}

// CTA 요금 페이지(https://www.transitchicago.com/fares/, 2026-12-21 — "Fare chart effective February 20, 2023") 발췌.
// 행마다 첫 칸이 요금 이름, 둘째 칸이 Full 요금. 금액에 `$` 가 없거나 각주 `*` 가 붙는다.
function ctaPage(lFare = '<strong>$2.50</strong> *', pass30 = '<b>75</b>'): string {
  return `<html><body>
<h2>Fare chart</h2><p>effective February 20, 2023</p>
<div class="responsive-table"><table class="styled">
  <thead><tr><th><strong>REGULAR&nbsp;FARES</strong></th><th><strong>Full</strong></th><th><strong>Reduced</strong></th><th><strong>Student</strong></th></tr></thead>
  <tbody>
    <tr><td><strong>&#39;L&#39; train fare</strong></td><td>${lFare}</td><td><strong>$1.25</strong></td><td><strong>$.75</strong></td></tr>
    <tr><td><strong>Bus fare</strong></td><td><strong>2.25</strong></td><td><strong>1.10</strong></td><td><strong>.75</strong></td></tr>
    <tr><td><strong>Transfer</strong><br />Up to 2 additional rides within 2 hrs</td><td><strong>Free</strong></td><td><strong>Free</strong></td><td><strong>Free</strong></td></tr>
  </tbody>
  <tbody id="passes">
    <tr><th><strong>PASSES<br />Unlimited rides for a period of time from first use. 1-Day = 24 hrs, etc. Valid on CTA and Pace.</strong></th><th><strong>Full</strong></th><th><strong>Reduced</strong></th><th>&nbsp;</th></tr>
    <tr><td><strong>1-Day CTA/Pace Pass</strong></td><td><strong>$5</strong></td><td>&nbsp;</td><td>&nbsp;</td></tr>
    <tr><td><strong>3-Day CTA/Pace Pass</strong></td><td><b>15</b></td><td>&nbsp;</td><td>&nbsp;</td></tr>
    <tr><td><strong>7-Day CTA/Pace Pass</strong></td><td><b>20</b></td><td>&nbsp;</td><td>&nbsp;</td></tr>
    <tr><td><strong>30-Day CTA/Pace Pass</strong></td><td>${pass30}</td><td><strong>$35 ** </strong></td><td>&nbsp;</td></tr>
  </tbody>
  <tbody>
    <tr><th><strong>OTHER FARES</strong></th><th><strong>Full</strong></th><th><strong>Reduced</strong></th><th><strong>Student</strong></th></tr>
    <tr><td><p><strong>&#39;L&#39; train fare from O&#39;Hare</strong><br />Deducted on entry at O&#39;Hare station, only.</p><p>Tip: Use an unlimited pass to board at O&#39;Hare for no additional charge.</p></td><td><strong>$5</strong></td><td><strong>$1.25</strong></td><td><strong>$.75</strong></td></tr>
    <tr><td><strong>Bus fare with cash on bus</strong><br />Fare applies if using cash/coins directly at farebox when boarding.</td><td><strong>2.50</strong></td><td><strong>1.25</strong></td><td><strong>.75</strong></td></tr>
    <tr><td><strong>Regional Connect Pass</strong><br />Valid on CTA and Pace at all times.</td><td><strong>30</strong></td><td>&nbsp;</td><td>&nbsp;</td></tr>
  </tbody>
</table></div>
<div class="responsive-table"><table class="styled"><tbody>
  <tr><td><strong>CTA Single-trip Ventra Ticket* </strong></td><td><strong>3</strong></td><td>good for up to 3 rides within 2 hours of use</td></tr>
  <tr><td><strong>1-Day Ventra Ticket </strong></td><td><b>5</b></td><td><em>buy at any Ventra Vending Machine</em></td></tr>
</tbody></table></div>
<p>* Applies at all train stations except O&rsquo;Hare (where a premium fare applies)</p>
</body></html>`;
}

// MARTA 요금 페이지(https://itsmarta.com/ride/how-to-pay/fares-and-transfers, 2026-12-23) 발췌. 요금 타일마다
// `<h3>이름</h3><span class="_cost_…">금액</span>`. 클래스 이름은 빌드 해시. 같은 이름이 직렬화된 JSON(`<script>`)
// 안에도 나오는데 그쪽은 금액 순서가 어긋나 있다 ("$95" 뒤에 "30-Day Pass", 그 뒤에 "$23.75").
function martaPage(standard = '$2.50', pass30 = '$95'): string {
  const tile = (name: string, cost: string) =>
    `<div class="_fareTile_14pyw_2"><div class="_fareTileHeaderContent_14pyw_15"><h3 class="_heading_16rw8_7 _heading_14pyw_21 _tileHeading_16rw8_52">${name}</h3><span class="_cost_14pyw_31 _tileHeading_16rw8_52">${cost}</span></div></div>`;
  return `<html><body>
<h2 class="_heading_16rw8_7">Fares</h2>
<h3 class="_heading_16rw8_7 _subsectionHeading_16rw8_44 _subsectionHeading_lj8pv_30">Rail, Bus, Rapid, and MARTA Reach</h3>${tile('Standard fare', standard)}${tile('Reduced fare', '$1.00')}${tile('Fare for Mobility patrons', 'Free')}${tile('Children', 'Free')}
<h3 class="_heading_16rw8_7 _subsectionHeading_16rw8_44 _subsectionHeading_lj8pv_30">Streetcar</h3>${tile('Regular fare', '$1.00')}
<h3 class="_heading_16rw8_7 _subsectionHeading_16rw8_44 _subsectionHeading_lj8pv_30">MARTA Mobility</h3>${tile('MARTA Mobility fare', '$4.00')}
<h2 class="_heading_16rw8_7">Passes</h2>${tile('1-Day (24-hr) Pass', '$9.00')}${tile('7-Day Pass', '$23.75')}${tile('30-Day Pass', pass30)}${tile('Streetcar 1-Day (24-hr) Pass', '$3.00')}${tile('10-Trip Pass', '$25')}
<p>Participating universities offer 30-Day Passes at discounted prices for students and faculty. Students can purchase these passes for $68.50</p>
<script>window.__data = ["Standard fare","$1.00","Streetcar 1-Day (24-hr) Pass","$95",{"_43":48},"30-Day Pass","$23.75"];</script>
</body></html>`;
}

// WMATA 패스 페이지(https://www.wmata.com/pay/pay-passes.html, 2026-12-29) 발췌. 사이트 머리의 요금 카드(철도·시내버스)와
// 패스 표. 월 패스 칸은 1회 요금 단계별 범위다.
function wmataPage(busFull = '$2.25', monthly = '$72.00 - $216.00'): string {
  const card = (title: string, full: string, reduced: string) => `
            <div class="cmp-metro-fare-card__box">
            <span class="cmp-metro-fare-card__box-title">${title}
                    <div class="cmp-metro-fare-card__icon" style="mask-image: url(/content/dam/wmata-com/imagery/icons/Bus.svg);">
                        <img class="cmp-metro-fare-card__icon-sizing-image" src="/content/dam/wmata-com/imagery/icons/Bus.svg" aria-hidden="true" alt=""/>
                    </div>
            </span>
                    <p class="cmp-metro-fare-card__box-desc">
                        Full fare
                        <span class="cmp-metro-fare-card__price">${full}</span>
                    </p>
                    <p class="cmp-metro-fare-card__box-desc">
                        Senior / Reduced fare
                        <span class="cmp-metro-fare-card__price">${reduced}</span>
                    </p>
            </div>`;
  const row = (type: string, cost: string) => `
                <tr>
                    <td>
                        <span class="cmp-fare-table__fare-type">${type}</span>    
                        <span class="cmp-fare-table__fare-cost">${cost}</span>
                    </td>
                </tr>`;
  return `<html><body>
<div class="metro-fare-card"><div>
    <a class="cmp-metro-fare-card" href="/pay.html">
        <span class="cmp-metro-fare-card__title">Metro Fares</span>${card('Rail, one-way', '$2.25-$6.75', '$1.10-$3.35')}${card('Local bus, one-way', busFull, '$1.10')}
    </a>
</div></div>
<div class="cmp-fare-table"><div class="cmp-fare-table__type"><p>Passes</p></div>
    <table><tbody>
            <tr><th scope="col">Fare Type</th><th scope="col">Price</th></tr>${row('7-Day Metro Bus + Regional Partners Pass', '$13.50')}${row('1-Day Metro Rail and Metro Bus Pass', '$13.50')}${row('3-Day Metro Rail and Metro Bus Pass', '$33.75')}${row('7-Day Metro Rail and Metro Bus Pass', '$60.75')}${row('Monthly Metro Rail and Metro Bus Pass', monthly)}${row('7-Day Short Trip Pass', '$40.50')}
    </tbody></table>
</div>
<div class="cmp-fare-table"><div class="cmp-fare-table__type"><p>Regional bus passes</p></div>
    <table><tbody>${row('7-Day Regional Bus Pass', '$13.50 (Reduced fare: $6.75)')}</tbody></table>
</div>
</body></html>`;
}

// MTS 요금표 페이지(https://www.sdmts.com/fares/fare-chart, 2026-12-29) 발췌. 첫 칸이 이름, 둘째 칸 앞에 모바일 전용
// 이름표 span 이 붙는다. 1회 요금 행의 첫 칸에는 아이콘 svg 가 있다.
function mtsPage(busAdult = '$3', monthStandard = '$85'): string {
  const label = (text: string) => `<span class="tw-inline tw-font-bold lg:tw-hidden">${text}</span>`;
  const oneWay = (name: string, adult: string, life: string, reduced: string) =>
    `<tr><td class="tw-py-4"><span class="tw-mr-1 tw-mt-0.5 tw-float-left"><svg height="18" width="18"><title>${name.replace(/<[^>]+>/g, '')} icon</title><path d="M0 0" fill="#0A0B09" /></svg></span><p>${name}</p></td><td class="tw-py-4">${label('Adult Fare: ')}${adult}</td><td class="tw-py-4">${label('PRONTO LIFE Fare: ')}${life}</td><td class="tw-py-4">${label('Reduced Fare: ')}${reduced}</td></tr>`;
  const pass = (name: string, standard: string, premium: string) =>
    `<tr><td>${name}</td><td>${label('Standard Price:')} ${standard}</td><td>${premium === '-' ? '-' : `${label('Premium Price:')} ${premium}`}</td></tr>`;
  return `<html><body>
<h2>One-Way Fares</h2>
<table class="table tw-table-auto"><thead><tr><th scope="col"><strong>One Way Fares</strong></th><th scope="col"><strong>Adult</strong></th><th scope="col"><strong>PRONTO LIFE</strong></th><th scope="col">Reduced Fare</th></tr></thead><tbody>${oneWay('<strong>MTS Trolley</strong>', '$3', '$2.50', '$1.50')}${oneWay('<strong>MTS Bus</strong>', busAdult, '$2.50', '$1.50')}${oneWay('<strong>MTS </strong><em><strong>Rapid Express</strong></em><strong>/Premium</strong><br><small>(Routes 280, 290)</small>', '$6', '—', '$3')}${oneWay('<strong>MTS Rural</strong><br><small>(Routes 888, 891, 892, 894)</small>', '$10', '—', '$5')}</tbody></table>
<h2>Pass Prices</h2>
<table class="table tw-table-auto"><thead><tr><th scope="col">Passes</th><th scope="col">Standard Price</th><th scope="col">Premium Price</th></tr></thead><tbody>${pass('Regional Adult Month Pass¹', monthStandard, '$125')}${pass('Regional PRONTO LIFE Month Pass¹', '$72', '-')}${pass('Regional Reduced Fare Month Pass¹', '$28', '$42')}${pass('Adult 1-Day Pass', '$7', '$14')}${pass('COASTER Adult Month Pass¹', '$185', '-')}</tbody></table>
<p>¹ Month passes are valid for a full calendar month (e.g. January 1-31, February 1-28).</p>
</body></html>`;
}

// SFMTA 요금 페이지(https://www.sfmta.com/getting-around/muni/fares, 2026-12-11) 구조를 본뜬 픽스처.
// 상품마다 <article>, 그 안에 결제 수단별 fare-title · fare-price · fare-help 묶음.
type SfmtaFare = { title: string; price: string; help?: string };

function sfmtaArticle(heading: string, teaser: string, fares: SfmtaFare[]): string {
  const items = fares
    .map(
      (fare) => `
          <div class="field__item">  <div class="paragraph paragraph--type--fare paragraph--view-mode--full">
          <div lang="en" class="field--type-string field--name-field-fare-title">
    <div class="field__items">
          <div lang="en" class="notranslate field__item"><span class="fare-title">${fare.title}</span>
</div>
      </div>
</div><div lang="en" class="field--type-string field--name-field-fare-price">
    <div class="field__items">
          <div lang="en" class="notranslate field__item"><span class="fare-price">${fare.price}</span>
</div>
      </div>
</div>${
        fare.help === undefined
          ? ''
          : `<div lang="en" class="field--type-string field--name-field-help-text">
    <div class="field__items">
          <div lang="en" class="notranslate field__item"><span class="fare-help">${fare.help}</span>
</div>
      </div>
</div>`
      }
      </div>
</div>`,
    )
    .join('');
  return `
    <div class="views-row">
<article class="node--published node node--type-fares node--view-mode-grid clearfix">
  <span lang="en" class="notranslate title"><h2><a href="/fares/x" hreflang="en">${heading}</a></h2></span><div lang="en" class="field--type-string-long field--name-field-teaser-text">
    <div class="field__items">
          <div lang="en" class="notranslate field__item">${teaser}</div>
      </div>
</div><div lang="en" class="field--type-entity-reference-revisions field--name-field-fare">
    <div class="field__items">${items}
      </div>
</div>
</article>
  </div>`;
}

const SFMTA_SINGLE_ADULT = sfmtaArticle(
  'Single Ride - Adult (ages 19-64)',
  'Adult single ride fare on Muni vehicles, good for 120 minutes of travel',
  [
    { title: 'MuniMobile / Clipper® / Credit/Debit', price: '$2.85' },
    { title: 'Cash/Metro Ticket Machine', price: '$3.00' },
  ],
);
const SFMTA_MONTHLY_ADULT = sfmtaArticle(
  'Monthly - Adult (ages 19-64)',
  'Unlimited access to all Muni vehicles for a calendar month',
  [
    { title: 'Clipper®', price: '$86', help: '&quot;M&quot; Pass: Muni (includes Cable Car)' },
    { title: 'Clipper®', price: '$104', help: '&quot;A&quot; Pass: Muni (includes Cable Car) + BART within SF' },
  ],
);
const SFMTA_OTHER_PRODUCTS = [
  sfmtaArticle('Single Ride - Discount', 'Discounted single ride fares for seniors and people with disabilities', [
    { title: 'MuniMobile/Clipper®', price: '$1.40' },
    { title: 'Cash/Metro Ticket Machine', price: '$1.50' },
  ]),
  sfmtaArticle('Monthly - Discount', 'Discounted unlimited monthly pass for eligible riders', [
    { title: 'Clipper®', price: '$43.00' },
  ]),
  sfmtaArticle('Lifeline Pass', 'Monthly pass for qualified customers on a limited income', [
    { title: 'Lifeline ID Card', price: '$43.00' },
  ]),
  sfmtaArticle('Visitor Passports', 'Unlimited rides on Muni, Muni Metro, historic streetcars, and cable cars', [
    { title: 'MuniMobile / Clipper®', price: '$15.00', help: '1-Day' },
    { title: 'MuniMobile / Clipper®', price: '$47.00', help: '7-Day' },
  ]),
].join('');

function sfmtaPage(...articles: string[]): string {
  return `<html><body><h3><b>Fare Options</b></h3><div class="view-content">${articles.join('')}</div></body></html>`;
}

const SFMTA_FARE_HTML = sfmtaPage(SFMTA_SINGLE_ADULT, SFMTA_MONTHLY_ADULT, SFMTA_OTHER_PRODUCTS);

// MTA 지하철·버스 요금 페이지(https://www.mta.info/fares-tolls/subway-bus, 2026-12-11) 발췌.
function mtaPage({ fare = '$3', weekCap = '$35', periodCap = '$35' } = {}): string {
  return `<html><body>
<div class="field field-label-hidden field--name-field-left-column field--type-text-long field--label-hidden field--item"><ul>
<li>The fare is <strong>${fare}</strong> for most riders on subways and local, limited, rush, and Select Bus Service buses.</li>
<li>Express buses cost <strong>$7.25.</strong></li>
<li><a href="/fares-tolls/subway-bus/reduced-fare">Reduced fares</a> for seniors and people with qualifying disabilities are half the regular fare.</li>
<li><a href="/fares-tolls/subway-bus/tap-and-ride">Tap and ride</a> with your contactless credit or debit card, smartphone, wearable device, or OMNY Card. You won't spend more than ${weekCap} a week on subway and local bus fares, or $67 on subway, local bus, and express bus rides.</li>
</ul>
</div>
<p>Tap and ride and you'll only pay for the subway and local bus rides you take up to a cap of ${periodCap} in a 7-day period, as long as you use the same OMNY Card, credit or debit card, or mobile device. If you ride express buses, you'll only pay $67 in a 7-day period for subway, local, and express bus rides.</p>
<p>The Reduced-Fare cap is $17.50. You can also buy a new Single-Ride OMNY ticket for $3.50.</p>
</body></html>`;
}

// LA Metro 요금 상한 페이지(https://www.metro.net/fares/fare-capping/, 2026-12-11) 발췌.
const LA_METRO_DISCOUNT_HTML = `<p role="heading" aria-label="Reduced Fare: Seniors/Persons with Disabilities" aria-level="4"><strong>Discount and Free Fares:</strong></p><ul><li><a href="https://www.metro.net/fares/seniors/"><b>Seniors and Persons with Disabilities</b></a>&nbsp;enjoy peak ($.75) and off-peak pricing ($.35). N<span style="font-style: inherit;">ever </span><span style="font-style: inherit; font-weight: inherit;">pay more than $2.50 a day and never more than $5 within seven days.</span></li><li>Students base fare $.75. Never pay more than $2.50 a day and never more than $6 within seven days.</li></ul>
<p><a href="https://www.metro.net/fares/ez-transit-pass/"><strong>EZ Transit Pass</strong></a><br />Ride local service on 23 transit agencies across the region with one monthly pass.</p>
<table><tr><td>EZ transit base pass</td><td>$110</td><td>$42</td></tr></table>`;

function laMetroRegular({ base = '$1.75', dayCap = '$5', sevenDayCap = '$18' } = {}): string {
  return `<p role="heading" aria-label="Regular Fare riders" aria-level="3"><strong>Regular Fare: </strong></p><ul><li role="heading" aria-label="Regular Fare riders" aria-level="3">Base fare ${base}</li><li role="heading" aria-label="Regular Fare riders" aria-level="3">Never pay more than ${dayCap} a day and never more than ${sevenDayCap} within seven days.</li></ul>`;
}

function laMetroPage(...parts: string[]): string {
  return `<html><body><h1>Fare Capping on Metro</h1>${parts.join('')}</body></html>`;
}

const LA_METRO_FARE_HTML = laMetroPage(laMetroRegular(), LA_METRO_DISCOUNT_HTML);

// King County Metro 요금 페이지(https://kingcounty.gov/en/dept/metro/fares-and-payment/prices, 2026-12-11) 발췌.
function kingCountyBlock(id: string, label: string, item: string, price: string): string {
  return `<div class="pricing-toggle pricing-block">
<input aria-hidden="true" id="toggle-${id}" type="checkbox" name="menu" />
<label aria-hidden="true" for="toggle-${id}" class="pricing-toggle-head pricing-block-title pricing-with-description">${label}</label>
<div class="pricing-toggle-inner">
<h3 class="sr-only">${label.replace(/<[^>]+>/g, '')}</h3>
<p class="pricing-block-description">Description.<br />
<a href="/en/dept/metro/fares-and-payment" class="link-emphasis">More</a></p>
</div>
<p class="pricing-block-item">${item} <span class="pricing-block-price">${price}</span></p>
</div>
`;
}

const KING_COUNTY_ADULT = kingCountyBlock('adult', 'Adult fares <span class="normal">(19 to 64 years)</span>', 'Single ride', '$3.00');
const KING_COUNTY_REDUCED = [
  kingCountyBlock('senior', 'Senior fares <span class="normal">(65+ years)</span>', 'Single ride', '$1.00'),
  kingCountyBlock('lift', 'ORCA LIFT <span class="normal">(Income-qualified)</span>', 'Single ride', '$1.00'),
  kingCountyBlock('access', 'Access Transportation <span class="normal">(Eligibility required)</span>', 'Single ride', '$1.75'),
].join('');
// 실제 페이지에 주석 처리된 채 남아 있는 Vanpool Pass 묶음 — 종전 정규식이 여기서 99 를 읽었다.
const KING_COUNTY_VANPOOL_COMMENT = `<!--
${kingCountyBlock('vanpool', 'Vanpool Pass', 'Unlimited rides on Metro', '$99.00/month').replace(
  'Description.',
  'A combination monthly pass valid for Metro Vanpool riders that provides unlimited rides on Metro buses and $99 towards your Vanpool fare.',
)}-->`;
const KING_COUNTY_PUGETPASS_BLOCK = kingCountyBlock('pugetpass', 'Monthly PugetPass', 'Unlimited rides', '<a href="#pugetpass">See cost</a>');

function kingCountyTable(rows: [string, string][]): string {
  return `<table class="traditional-table-striped">
        <thead>
          <tr>
            <th>Trip value</th>
            <th>Pass total cost per month</th>
          </tr>
        </thead>
        <tbody>${rows
          .map(
            ([trip, cost]) => `
          <tr>
            <td>${trip}</td>
            <td>${cost}</td>
          </tr>`,
          )
          .join('')}
        </tbody>
      </table>`;
}

const KING_COUNTY_PUGETPASS_ROWS: [string, string][] = [
  ['$1.00', '$36.00'],
  ['$1.50<br />', '$54.00'],
  ['$2.75', '$99.00'],
  ['$3.00', '$108.00'],
  ['$3.25', '$117.00'],
];

function kingCountyPage(...parts: string[]): string {
  return `<html><body><div id="prices-2025"><h2>Types of fares</h2><p>Effective: September 1, 2025</p>
<div class="pricing-block-wrapper mt-4 mb-4">
<!-- pricing info -->
${parts.join('')}</div></div></body></html>`;
}

const KING_COUNTY_FARE_HTML = kingCountyPage(
  KING_COUNTY_ADULT,
  KING_COUNTY_REDUCED,
  KING_COUNTY_VANPOOL_COMMENT,
  KING_COUNTY_PUGETPASS_BLOCK,
  kingCountyTable(KING_COUNTY_PUGETPASS_ROWS),
);

describe('parseSfmtaFareHtml', () => {
  it('성인 "M" Pass 와 성인 Clipper 1회 요금을 읽는다', () => {
    expect(parseSfmtaFareHtml(SFMTA_FARE_HTML)).toEqual({ singleRide: 2.85, monthlyPass: 86 });
  });

  it('상품 순서가 바뀌어도 같은 값을 읽는다', () => {
    const html = sfmtaPage(SFMTA_OTHER_PRODUCTS, SFMTA_MONTHLY_ADULT, SFMTA_SINGLE_ADULT);
    expect(parseSfmtaFareHtml(html)).toEqual({ singleRide: 2.85, monthlyPass: 86 });
  });

  it('성인 상품이 없으면 할인·Lifeline·Visitor Passport 요금을 대신 읽지 않는다', () => {
    expect(parseSfmtaFareHtml(sfmtaPage(SFMTA_OTHER_PRODUCTS))).toEqual({});
  });

  it('"M" Pass 가 없으면 "A" Pass 를 월 정기권으로 읽지 않는다', () => {
    const onlyAPass = sfmtaArticle('Monthly - Adult (ages 19-64)', 'Unlimited access', [
      { title: 'Clipper®', price: '$104', help: '&quot;A&quot; Pass: Muni (includes Cable Car) + BART within SF' },
    ]);
    expect(parseSfmtaFareHtml(sfmtaPage(SFMTA_SINGLE_ADULT, onlyAPass)).monthlyPass).toBeUndefined();
  });

  it('성인 1회 요금에 Clipper 요금이 없으면 현금가를 읽지 않는다', () => {
    const cashOnly = sfmtaArticle('Single Ride - Adult (ages 19-64)', 'Adult single ride fare', [
      { title: 'Cash/Metro Ticket Machine', price: '$3.00' },
    ]);
    expect(parseSfmtaFareHtml(sfmtaPage(cashOnly, SFMTA_MONTHLY_ADULT)).singleRide).toBeUndefined();
  });

  it('같은 상품이 두 번 렌더링돼도 금액이 같으면 읽는다', () => {
    const html = sfmtaPage(SFMTA_SINGLE_ADULT, SFMTA_MONTHLY_ADULT, SFMTA_SINGLE_ADULT, SFMTA_MONTHLY_ADULT);
    expect(parseSfmtaFareHtml(html)).toEqual({ singleRide: 2.85, monthlyPass: 86 });
  });

  it('같은 제목의 상품이 서로 다른 금액이면 읽지 않는다', () => {
    const otherMPass = sfmtaArticle('Monthly - Adult (ages 19-64)', 'Unlimited access', [
      { title: 'Clipper®', price: '$90', help: '&quot;M&quot; Pass: Muni (includes Cable Car)' },
    ]);
    const html = sfmtaPage(SFMTA_SINGLE_ADULT, SFMTA_MONTHLY_ADULT, otherMPass);
    expect(parseSfmtaFareHtml(html)).toEqual({ singleRide: 2.85 });
  });

  it('"M" Pass 의 따옴표가 둥근 따옴표여도 읽는다', () => {
    for (const help of ['&ldquo;M&rdquo; Pass: Muni', '“M” Monthly Pass']) {
      const article = sfmtaArticle('Monthly - Adult (ages 19-64)', 'Unlimited access', [
        { title: 'Clipper®', price: '$86', help },
      ]);
      expect(parseSfmtaFareHtml(sfmtaPage(article)).monthlyPass).toBe(86);
    }
  });

  it('금액이 범위를 벗어나면 읽지 않는다', () => {
    const odd = sfmtaArticle('Monthly - Adult (ages 19-64)', 'Unlimited access', [
      { title: 'Clipper®', price: '$860', help: '&quot;M&quot; Pass: Muni (includes Cable Car)' },
    ]);
    expect(parseSfmtaFareHtml(sfmtaPage(odd)).monthlyPass).toBeUndefined();
  });

  it('빈 HTML: 빈 객체 반환', () => {
    expect(parseSfmtaFareHtml('')).toEqual({});
  });
});

describe('monthlyFromSevenDayCap', () => {
  it('7일 상한 × 30/7 을 소수 둘째 자리로 반올림한다', () => {
    expect(monthlyFromSevenDayCap(35)).toBe(150);
    expect(monthlyFromSevenDayCap(18)).toBe(77.14);
  });
});

describe('parseMtaFareHtml', () => {
  it('탭 결제 1회 요금 3 과 7일 상한 35 × 30/7 = 150 을 읽는다', () => {
    expect(parseMtaFareHtml(mtaPage())).toEqual({ singleRide: 3, monthlyPass: 150 });
  });

  it('급행버스 요금·급행 포함 상한(67)·할인 상한(17.50)·Single-Ride 티켓(3.50)을 읽지 않는다', () => {
    const html = mtaPage().replace(/The fare is[^\n]*\n/, '').replace(/more than \$35 a week/, 'a lot').replace(/cap of \$35/, 'limit');
    expect(parseMtaFareHtml(html)).toEqual({});
  });

  it('상한 문구들의 금액이 서로 다르면 monthlyPass 를 정하지 않는다', () => {
    expect(parseMtaFareHtml(mtaPage({ weekCap: '$36', periodCap: '$35' }))).toEqual({ singleRide: 3 });
  });

  it('상한 문구가 하나만 남아도 읽는다', () => {
    const html = mtaPage().replace(/<p>Tap and ride and you'll[^\n]*\n/, '');
    expect(parseMtaFareHtml(html)).toEqual({ singleRide: 3, monthlyPass: 150 });
  });

  it('금액이 범위를 벗어나면 읽지 않는다', () => {
    expect(parseMtaFareHtml(mtaPage({ fare: '$30', weekCap: '$350', periodCap: '$350' }))).toEqual({});
    expect(parseMtaFareHtml(mtaPage({ weekCap: '$5', periodCap: '$5' }))).toEqual({ singleRide: 3 });
  });

  it('빈 HTML·차단 페이지: 빈 객체 반환', () => {
    expect(parseMtaFareHtml('')).toEqual({});
    expect(parseMtaFareHtml('<HTML><HEAD><TITLE>Access Denied</TITLE></HEAD><BODY><H1>Access Denied</H1></BODY></HTML>')).toEqual({});
  });
});

describe('parseLaMetroFareHtml', () => {
  it('일반 요금 1.75 와 7일 상한 18 × 30/7 = 77.14 를 읽는다', () => {
    expect(parseLaMetroFareHtml(LA_METRO_FARE_HTML)).toEqual({ singleRide: 1.75, monthlyPass: 77.14 });
  });

  it('일반 요금 묶음이 없으면 할인 상한(5·6)·EZ Transit Pass(110)를 대신 읽지 않는다', () => {
    expect(parseLaMetroFareHtml(laMetroPage(LA_METRO_DISCOUNT_HTML))).toEqual({});
  });

  it('1일 상한을 7일 상한으로 읽지 않는다', () => {
    const html = laMetroPage(laMetroRegular().replace(' and never more than $18 within seven days', ''), LA_METRO_DISCOUNT_HTML);
    expect(parseLaMetroFareHtml(html)).toEqual({ singleRide: 1.75 });
  });

  it('일반 요금 묶음이 서로 다른 금액으로 두 번 나오면 읽지 않는다', () => {
    const html = laMetroPage(laMetroRegular(), laMetroRegular({ base: '$2.00', sevenDayCap: '$20' }));
    expect(parseLaMetroFareHtml(html)).toEqual({});
  });

  it('금액이 범위를 벗어나면 읽지 않는다', () => {
    expect(parseLaMetroFareHtml(laMetroPage(laMetroRegular({ base: '$175', sevenDayCap: '$180' })))).toEqual({});
  });

  it('빈 HTML: 빈 객체 반환', () => {
    expect(parseLaMetroFareHtml('')).toEqual({});
  });
});

describe('parseKingCountyFareHtml', () => {
  it('성인 ORCA 1회 요금 3 과 그 요금 가치의 Monthly PugetPass 108 을 읽는다', () => {
    expect(parseKingCountyFareHtml(KING_COUNTY_FARE_HTML)).toEqual({ singleRide: 3, monthlyPass: 108 });
  });

  it('주석 속 Vanpool Pass 99 를 읽지 않는다 (표가 없으면 monthlyPass 미정)', () => {
    const html = kingCountyPage(KING_COUNTY_ADULT, KING_COUNTY_REDUCED, KING_COUNTY_VANPOOL_COMMENT, KING_COUNTY_PUGETPASS_BLOCK);
    expect(parseKingCountyFareHtml(html)).toEqual({ singleRide: 3 });
  });

  it('성인 요금이 바뀌면 그 요금 가치의 행을 읽는다', () => {
    const html = kingCountyPage(
      kingCountyBlock('adult', 'Adult fares <span class="normal">(19 to 64 years)</span>', 'Single ride', '$3.25'),
      KING_COUNTY_REDUCED,
      kingCountyTable(KING_COUNTY_PUGETPASS_ROWS),
    );
    expect(parseKingCountyFareHtml(html)).toEqual({ singleRide: 3.25, monthlyPass: 117 });
  });

  it('성인 묶음이 없으면 할인·ORCA LIFT·Access 요금을 대신 읽지 않고 monthlyPass 도 정하지 않는다', () => {
    const html = kingCountyPage(KING_COUNTY_REDUCED, kingCountyTable(KING_COUNTY_PUGETPASS_ROWS));
    expect(parseKingCountyFareHtml(html)).toEqual({});
  });

  it('표에 성인 요금 가치의 행이 없으면 다른 행을 읽지 않는다', () => {
    const rows = KING_COUNTY_PUGETPASS_ROWS.filter(([trip]) => trip !== '$3.00');
    expect(parseKingCountyFareHtml(kingCountyPage(KING_COUNTY_ADULT, kingCountyTable(rows)))).toEqual({ singleRide: 3 });
  });

  it('표에 열이 더해져 행의 칸이 2개가 아니면 monthlyPass 를 정하지 않는다', () => {
    const table = kingCountyTable(KING_COUNTY_PUGETPASS_ROWS).replace(/<\/td>\n\s*<\/tr>/g, '</td><td>$1.00</td></tr>');
    expect(table).toContain('<td>$108.00</td><td>$1.00</td></tr>');
    expect(parseKingCountyFareHtml(kingCountyPage(KING_COUNTY_ADULT, table))).toEqual({ singleRide: 3 });
  });

  it('같은 요금 가치의 행이 서로 다른 금액이면 monthlyPass 를 정하지 않는다', () => {
    const html = kingCountyPage(
      KING_COUNTY_ADULT,
      kingCountyTable(KING_COUNTY_PUGETPASS_ROWS),
      kingCountyTable([['$3.00', '$112.00']]),
    );
    expect(parseKingCountyFareHtml(html)).toEqual({ singleRide: 3 });
  });

  it('성인 묶음이 서로 다른 금액으로 두 번 나오면 읽지 않는다', () => {
    const html = kingCountyPage(
      KING_COUNTY_ADULT,
      kingCountyBlock('adult2', 'Adult fares', 'Single ride', '$3.25'),
      kingCountyTable(KING_COUNTY_PUGETPASS_ROWS),
    );
    expect(parseKingCountyFareHtml(html)).toEqual({});
  });

  it('금액이 범위를 벗어나면 읽지 않는다', () => {
    const html = kingCountyPage(KING_COUNTY_ADULT, kingCountyTable([['$3.00', '$1080.00']]));
    expect(parseKingCountyFareHtml(html)).toEqual({ singleRide: 3 });
  });

  it('빈 HTML: 빈 객체 반환', () => {
    expect(parseKingCountyFareHtml('')).toEqual({});
  });
});

describe('parseCapMetroFareHtml', () => {
  it('"Local Fares" 표의 1회 1.25 와 월 상한 41.25 를 읽는다 (ADR-111)', () => {
    expect(parseCapMetroFareHtml(CAPMETRO_FARE_HTML)).toEqual({ singleRide: 1.25, monthlyPass: 41.25 });
  });

  it('2027-01-10 인상 뒤 페이지(1.50 / 49.50)면 새 값을 읽는다', () => {
    expect(parseCapMetroFareHtml(capMetroPage(capMetroLocal('$1.50', '$49.50'), CAPMETRO_OTHER_FARES))).toEqual({
      singleRide: 1.5,
      monthlyPass: 49.5,
    });
  });

  it('"Local Fares" 표가 없으면 Commuter·Reduced·Equifare 요금을 대신 읽지 않는다', () => {
    expect(parseCapMetroFareHtml(capMetroPage(CAPMETRO_OTHER_FARES))).toEqual({});
  });

  it('"Local Fares" 표가 서로 다른 금액으로 두 번 나오면 읽지 않는다 (예: 인상 전·후 표를 함께 실음)', () => {
    expect(parseCapMetroFareHtml(capMetroPage(capMetroLocal(), capMetroLocal('$1.50', '$49.50')))).toEqual({});
  });

  it('같은 금액으로 두 번 나오면 읽는다', () => {
    expect(parseCapMetroFareHtml(capMetroPage(capMetroLocal(), capMetroLocal()))).toEqual({
      singleRide: 1.25,
      monthlyPass: 41.25,
    });
  });

  it('금액이 범위를 벗어나면 읽지 않는다', () => {
    expect(parseCapMetroFareHtml(capMetroPage(capMetroLocal('$12.00', '$400.00')))).toEqual({});
  });

  it('"Local Fares" 표에 금액을 못 읽는 같은 이름 행이 섞이면 그 값은 정하지 않는다', () => {
    expect(parseCapMetroFareHtml(capMetroPage(capMetroLocal(), capMetroLocal('Free', '$41.25')))).toEqual({
      monthlyPass: 41.25,
    });
  });

  it('빈 HTML: 빈 객체 반환', () => {
    expect(parseCapMetroFareHtml('')).toEqual({});
  });
});

describe('parseDartFareHtml', () => {
  it('Local Monthly Pass 126 을 읽는다 — Regional 192·1,920·휘발유 2.679 아님 (ADR-111)', () => {
    expect(parseDartFareHtml(dartPage())).toEqual({ monthlyPass: 126 });
  });

  it('singleRide 는 읽지 않는다 (페이지에 없음 — 3-Hour Pass 는 정적 값)', () => {
    expect(parseDartFareHtml(dartPage())).not.toHaveProperty('singleRide');
  });

  it('두 문구의 금액이 서로 다르면 읽지 않는다', () => {
    expect(parseDartFareHtml(dartPage('$126.00', '$130'))).toEqual({});
  });

  it('한 문구만 남아도 읽는다', () => {
    expect(parseDartFareHtml(dartPage('$126.00', '').replace('A  Local Monthly Pass includes', ''))).toEqual({
      monthlyPass: 126,
    });
  });

  it('금액이 범위를 벗어나면 읽지 않는다', () => {
    expect(parseDartFareHtml(dartPage('$1,260.00', '$1,260'))).toEqual({});
  });

  it('빈 HTML·Angular 껍데기 페이지: 빈 객체 반환', () => {
    expect(parseDartFareHtml('')).toEqual({});
    expect(parseDartFareHtml('<html><body><app-root></app-root></body></html>')).toEqual({});
  });
});

describe('parseCtaFareHtml', () => {
  it("'L' 전철 1회 2.50·30-Day Pass 75 를 읽는다 — 버스 2.25·O'Hare 5·1-Day 5·Reduced 35 아님 (ADR-113)", () => {
    expect(parseCtaFareHtml(ctaPage())).toEqual({ singleRide: 2.5, monthlyPass: 75 });
  });

  it('`$`·각주 표시가 있든 없든 읽는다', () => {
    expect(parseCtaFareHtml(ctaPage('2.75', '<strong>$85</strong> *'))).toEqual({ singleRide: 2.75, monthlyPass: 85 });
  });

  it('이름이 정확히 같은 행만 읽는다 — 그 행이 없으면 다른 행으로 대신하지 않는다', () => {
    const html = ctaPage().replace('&#39;L&#39; train fare</strong>', 'Rail fare</strong>').replace('30-Day CTA/Pace Pass', '30-Day Pass');
    expect(parseCtaFareHtml(html)).toEqual({});
  });

  it('같은 이름의 행이 서로 다른 금액으로 두 번 나오면 읽지 않는다', () => {
    expect(parseCtaFareHtml(ctaPage() + ctaPage('$2.75', '85'))).toEqual({});
  });

  it('같은 금액으로 두 번 나오면 읽는다', () => {
    expect(parseCtaFareHtml(ctaPage() + ctaPage())).toEqual({ singleRide: 2.5, monthlyPass: 75 });
  });

  it('금액을 못 읽는 칸·범위 밖 금액이면 그 값은 정하지 않는다', () => {
    expect(parseCtaFareHtml(ctaPage('Free', '750'))).toEqual({});
    expect(parseCtaFareHtml(ctaPage() + ctaPage('$2.50', 'See below'))).toEqual({ singleRide: 2.5 });
  });

  it('주석 처리된 행은 읽지 않는다', () => {
    const html = ctaPage().replace('<tbody id="passes">', '<tbody id="passes"><!-- <tr><td>30-Day CTA/Pace Pass</td><td>99</td></tr> -->');
    expect(parseCtaFareHtml(html)).toEqual({ singleRide: 2.5, monthlyPass: 75 });
  });

  it('빈 HTML: 빈 객체 반환', () => {
    expect(parseCtaFareHtml('')).toEqual({});
  });

  it('일반 파서(parseFareHtml)는 이 페이지에서 값을 읽지 못한다 — 전용 파서가 필요한 이유', () => {
    expect(parseFareHtml(ctaPage(), 'CTA')).toEqual({});
  });
});

describe('parseMartaFareHtml', () => {
  it('Standard fare 2.50·30-Day Pass 95 를 읽는다 — Reduced 1·스트리트카 1·7-Day 23.75·대학 할인 68.50 아님 (ADR-116)', () => {
    expect(parseMartaFareHtml(martaPage())).toEqual({ singleRide: 2.5, monthlyPass: 95 });
  });

  it('구역 제목 바로 뒤의 첫 타일도 이름만으로 읽는다 (제목과 이름이 붙지 않는다)', () => {
    const html = martaPage().replace(/<h3[^>]*>Rail, Bus, Rapid, and MARTA Reach<\/h3>/, '');
    expect(parseMartaFareHtml(html)).toEqual({ singleRide: 2.5, monthlyPass: 95 });
  });

  it('요금이 바뀐 페이지면 새 값을 읽는다', () => {
    expect(parseMartaFareHtml(martaPage('$2.75', '$100.00'))).toEqual({ singleRide: 2.75, monthlyPass: 100 });
  });

  it('script 안 직렬화 데이터는 읽지 않는다', () => {
    const html = martaPage().replace(/<h3[^>]*>Standard fare<\/h3>/, '<h3>Base fare</h3>');
    expect(parseMartaFareHtml(html)).toEqual({ monthlyPass: 95 });
  });

  it('이름이 정확히 같은 타일만 읽는다 — 그 타일이 없으면 다른 타일로 대신하지 않는다', () => {
    const html = martaPage().replace('>Standard fare<', '>Standard fare (Breeze)<').replace('>30-Day Pass<', '>30-Day Pass (Breeze)<');
    expect(parseMartaFareHtml(html)).toEqual({});
  });

  it('같은 이름의 타일이 서로 다른 금액으로 두 번 나오면 읽지 않고, 같은 금액이면 읽는다', () => {
    expect(parseMartaFareHtml(martaPage() + martaPage('$2.75', '$100'))).toEqual({});
    expect(parseMartaFareHtml(martaPage() + martaPage())).toEqual({ singleRide: 2.5, monthlyPass: 95 });
  });

  it('금액을 못 읽는 타일·범위 밖 금액이면 그 값은 정하지 않는다', () => {
    expect(parseMartaFareHtml(martaPage('Free', '$950'))).toEqual({});
    expect(parseMartaFareHtml(martaPage('$2.50+', '$95'))).toEqual({ monthlyPass: 95 });
  });

  it('주석 처리된 타일은 읽지 않는다', () => {
    const html = martaPage().replace('<h2 class="_heading_16rw8_7">Passes</h2>', '<!-- <h3>30-Day Pass</h3><span>$80</span> --><h2>Passes</h2>');
    expect(parseMartaFareHtml(html)).toEqual({ singleRide: 2.5, monthlyPass: 95 });
  });

  it('빈 HTML: 빈 객체 반환', () => {
    expect(parseMartaFareHtml('')).toEqual({});
  });

  it('일반 파서(parseFareHtml)는 이 페이지에서 1회 요금을 읽지 못한다 — 전용 파서가 필요한 이유', () => {
    expect(parseFareHtml(martaPage(), 'MARTA').singleRide).toBeUndefined();
  });
});

describe('parseWmataFareHtml', () => {
  it('시내버스 Full fare 2.25·월 패스 범위의 가장 낮은 값 72 를 읽는다 — 철도 거리 요금·할인·7-Day 아님 (ADR-120)', () => {
    expect(parseWmataFareHtml(wmataPage())).toEqual({ singleRide: 2.25, monthlyPass: 72 });
  });

  it('요금이 바뀐 페이지면 새 값을 읽는다 (월 패스 단계가 하나뿐인 칸도 읽는다)', () => {
    expect(parseWmataFareHtml(wmataPage('$2.50', '$80.00 - $240.00'))).toEqual({ singleRide: 2.5, monthlyPass: 80 });
    expect(parseWmataFareHtml(wmataPage('$2.25', '$72.00'))).toEqual({ singleRide: 2.25, monthlyPass: 72 });
  });

  it('철도 카드의 Full fare("$2.25-$6.75")는 1회 요금으로 읽지 않는다 — 버스 카드가 없으면 정하지 않는다', () => {
    const html = wmataPage().replace('Local bus, one-way', 'Express bus, one-way');
    expect(parseWmataFareHtml(html)).toEqual({ monthlyPass: 72 });
  });

  it('이름이 정확히 같은 패스 행만 읽는다 — 없으면 다른 패스로 대신하지 않는다', () => {
    const html = wmataPage().replace('>Monthly Metro Rail and Metro Bus Pass<', '>Monthly Metro Rail Pass<');
    expect(parseWmataFareHtml(html)).toEqual({ singleRide: 2.25 });
  });

  it('같은 칸이 서로 다른 금액으로 두 번 나오면 읽지 않고, 같은 금액이면 읽는다', () => {
    expect(parseWmataFareHtml(wmataPage() + wmataPage('$2.50', '$80.00 - $240.00'))).toEqual({});
    expect(parseWmataFareHtml(wmataPage() + wmataPage())).toEqual({ singleRide: 2.25, monthlyPass: 72 });
  });

  it('금액을 못 읽는 칸·범위 밖 금액이면 그 값은 정하지 않는다', () => {
    expect(parseWmataFareHtml(wmataPage('Free', 'Varies'))).toEqual({});
    expect(parseWmataFareHtml(wmataPage('$2.25', '$720.00 - $2,160.00'))).toEqual({ singleRide: 2.25 });
  });

  it('주석·script 안의 칸은 읽지 않는다', () => {
    const stale =
      '<span class="cmp-fare-table__fare-type">Monthly Metro Rail and Metro Bus Pass</span><span class="cmp-fare-table__fare-cost">$64.00 - $192.00</span>';
    expect(parseWmataFareHtml(`<!-- ${stale} -->${wmataPage()}<script>var t='${stale}';</script>`)).toEqual({
      singleRide: 2.25,
      monthlyPass: 72,
    });
  });

  it('빈 HTML: 빈 객체 반환', () => {
    expect(parseWmataFareHtml('')).toEqual({});
  });

  it('일반 파서(parseFareHtml)는 이 페이지에서 월 패스를 읽지 못한다 — 전용 파서가 필요한 이유', () => {
    expect(parseFareHtml(wmataPage(), 'WMATA').monthlyPass).toBeUndefined();
  });
});

describe('parseMtsFareHtml', () => {
  it('MTS Bus Adult 3·Regional Adult Month Pass Standard 85 를 읽는다 — PRONTO LIFE·Reduced·Premium·급행 아님 (ADR-120)', () => {
    expect(parseMtsFareHtml(mtsPage())).toEqual({ singleRide: 3, monthlyPass: 85 });
  });

  it('요금이 바뀐 페이지면 새 값을 읽는다', () => {
    expect(parseMtsFareHtml(mtsPage('$3.25', '$90'))).toEqual({ singleRide: 3.25, monthlyPass: 90 });
  });

  it('아이콘 svg 안의 글자는 이름으로 읽지 않는다', () => {
    expect(parseMtsFareHtml(mtsPage().replace(/<title>[^<]*<\/title>/g, '<title>MTS Bus</title>'))).toEqual({
      singleRide: 3,
      monthlyPass: 85,
    });
  });

  it('이름이 정확히 같은 행만 읽는다 — 없으면 다른 행(트롤리·PRONTO LIFE 정기권)으로 대신하지 않는다', () => {
    const html = mtsPage()
      .replace('<strong>MTS Bus</strong>', '<strong>MTS Bus (cash)</strong>')
      .replace('Regional Adult Month Pass¹', 'Adult Month Pass¹');
    expect(parseMtsFareHtml(html)).toEqual({});
  });

  it('같은 이름의 행이 서로 다른 금액으로 두 번 나오면 읽지 않고, 같은 금액이면 읽는다', () => {
    expect(parseMtsFareHtml(mtsPage() + mtsPage('$3.25', '$90'))).toEqual({});
    expect(parseMtsFareHtml(mtsPage() + mtsPage())).toEqual({ singleRide: 3, monthlyPass: 85 });
  });

  it('금액을 못 읽는 칸·범위 밖 금액이면 그 값은 정하지 않는다', () => {
    expect(parseMtsFareHtml(mtsPage('Free', '—'))).toEqual({});
    expect(parseMtsFareHtml(mtsPage('$3', '$850'))).toEqual({ singleRide: 3 });
  });

  it('주석 처리된 행은 읽지 않는다', () => {
    const html = mtsPage().replace('<h2>Pass Prices</h2>', '<!-- <table><tr><td>Regional Adult Month Pass</td><td>$72</td></tr></table> --><h2>Pass Prices</h2>');
    expect(parseMtsFareHtml(html)).toEqual({ singleRide: 3, monthlyPass: 85 });
  });

  it('빈 HTML: 빈 객체 반환', () => {
    expect(parseMtsFareHtml('')).toEqual({});
  });

  it('일반 파서(parseFareHtml)는 이 페이지에서 월 정기권을 읽지 못한다 — 전용 파서가 필요한 이유', () => {
    expect(parseFareHtml(mtsPage(), 'MTS').monthlyPass).toBeUndefined();
  });
});

describe('parseFareHtml', () => {
  it('저소득층 정기권(Lifeline)을 일반 월 정기권으로 읽지 않는다', () => {
    const html = '<h3>Lifeline Pass</h3><p>Monthly pass for qualified customers on a limited income</p><b>$43.00</b>';
    expect(parseFareHtml(html, 'SFMTA').monthlyPass).toBeUndefined();
  });

  it('정상 HTML 파싱: 1회권 + 월정기권', () => {
    const fares = parseFareHtml(VALID_FARE_HTML, 'MTA');
    expect(fares.singleRide).toBe(2.9);
    expect(fares.monthlyPass).toBe(132);
  });

  it('빈 HTML: 빈 객체 반환', () => {
    const fares = parseFareHtml('', 'MTA');
    expect(fares.singleRide).toBeUndefined();
    expect(fares.monthlyPass).toBeUndefined();
  });

  it('1회권만 있는 경우', () => {
    const html = '<p>Single fare: $2.75</p>';
    const fares = parseFareHtml(html, 'Metro');
    expect(fares.singleRide).toBe(2.75);
    expect(fares.monthlyPass).toBeUndefined();
  });

  it('월정기권만 있는 경우', () => {
    const html = '<p>Monthly Unlimited: $100.00</p>';
    const fares = parseFareHtml(html, 'Metro');
    expect(fares.singleRide).toBeUndefined();
    expect(fares.monthlyPass).toBe(100);
  });

  it('비정상적인 값 무시 (1회권 > $10)', () => {
    const html = '<p>$15.00 per ride</p>';
    const fares = parseFareHtml(html, 'Metro');
    expect(fares.singleRide).toBeUndefined();
  });

  it('비정상적인 값 무시 (월정기권 > $300)', () => {
    const html = '<p>Monthly Pass: $350.00</p>';
    const fares = parseFareHtml(html, 'Metro');
    expect(fares.monthlyPass).toBeUndefined();
  });

  it('다양한 패턴 인식', () => {
    const html1 = '<p>Adult fare: $3.00</p>';
    const html2 = '<p>$2.50 subway fare</p>';
    const html3 = '<p>Unlimited ride monthly: $90.00</p>';

    expect(parseFareHtml(html1, 'MTA').singleRide).toBe(3);
    expect(parseFareHtml(html2, 'MTA').singleRide).toBe(2.5);
    expect(parseFareHtml(html3, 'MTA').monthlyPass).toBe(90);
  });
});

describe('constants', () => {
  it('CITY_CONFIGS: 11개 미국 도시', () => {
    expect(Object.keys(CITY_CONFIGS)).toHaveLength(11);
    expect(CITY_CONFIGS.dc).toBeDefined();
    expect(CITY_CONFIGS.sandiego).toBeDefined();
    expect(CITY_CONFIGS.atlanta).toBeDefined();
    expect(CITY_CONFIGS.chicago).toBeDefined();
    expect(CITY_CONFIGS.dallas).toBeDefined();
    expect(CITY_CONFIGS.austin).toBeDefined();
    expect(CITY_CONFIGS.nyc).toBeDefined();
    expect(CITY_CONFIGS.la).toBeDefined();
    expect(CITY_CONFIGS.sf).toBeDefined();
    expect(CITY_CONFIGS.seattle).toBeDefined();
    expect(CITY_CONFIGS.boston).toBeDefined();
  });

  it('각 도시 설정에 fareUrl + agency + staticFares 포함', () => {
    for (const config of Object.values(CITY_CONFIGS)) {
      expect(config.fareUrl).toBeDefined();
      expect(config.fareUrl).toMatch(/^https?:\/\//);
      expect(config.agency).toBeDefined();
      expect(config.staticFares).toBeDefined();
      expect(config.staticFares.singleRide).toBeGreaterThan(0);
      expect(config.staticFares.monthlyPass).toBeGreaterThan(0);
      expect(config.staticFares.taxiBase).toBeGreaterThan(0);
    }
  });

  it('도시별 교통 기관 정의', () => {
    expect(CITY_CONFIGS.nyc.agency).toBe('MTA');
    expect(CITY_CONFIGS.la.agency).toBe('LA Metro');
    expect(CITY_CONFIGS.sf.agency).toBe('SFMTA');
    expect(CITY_CONFIGS.seattle.agency).toBe('King County Metro');
    expect(CITY_CONFIGS.boston.agency).toBe('MBTA');
    expect(CITY_CONFIGS.dallas.agency).toBe('DART');
    expect(CITY_CONFIGS.austin.agency).toBe('CapMetro');
    expect(CITY_CONFIGS.chicago.agency).toBe('CTA');
    expect(CITY_CONFIGS.atlanta.agency).toBe('MARTA');
    expect(CITY_CONFIGS.dc.agency).toBe('WMATA');
    expect(CITY_CONFIGS.sandiego.agency).toBe('MTS');
  });

  it('워싱턴 DC 정적 값 — 시내버스 2.25·월 패스 가장 낮은 단계 72, 택시 4.00 은 DFHV 요금 안내로 근거 문서를 따로 남긴다 (ADR-120)', () => {
    expect(CITY_CONFIGS.dc.staticFares).toEqual({ singleRide: 2.25, monthlyPass: 72, taxiBase: 4 });
    expect(CITY_CONFIGS.dc).not.toHaveProperty('staticFields');
    expect(CITY_CONFIGS.dc.fareUrl).toBe('https://www.wmata.com/pay/pay-passes.html');
    expect(CITY_CONFIGS.dc.taxiSource).toEqual({
      category: 'transport',
      name: 'DC 차량영업국(DFHV) 택시 요금 안내 (2024-08-02 시행 요금)',
      url: 'https://dfhv.dc.gov/page/taxicab-fares',
      accessedAt: '2026-12-29',
    });
  });

  it('샌디에이고 정적 값 — MTS Bus 3·Regional Adult Month Pass 85, 택시 4.00 은 MTS 2026 최대 요금 공고로 근거 문서를 따로 남긴다 (ADR-120)', () => {
    expect(CITY_CONFIGS.sandiego.staticFares).toEqual({ singleRide: 3, monthlyPass: 85, taxiBase: 4 });
    expect(CITY_CONFIGS.sandiego).not.toHaveProperty('staticFields');
    expect(CITY_CONFIGS.sandiego.fareUrl).toBe('https://www.sdmts.com/fares/fare-chart');
    expect(CITY_CONFIGS.sandiego.taxiSource).toEqual({
      category: 'transport',
      name: 'MTS 2026 택시 최대 요금 공청회 공고 (일반 택시 flag drop)',
      url: 'https://www.sdmts.com/sites/default/files/2026-02/public-hearing-notice-2026-taxicab-maximum-rates-of-fare-2.pdf',
      accessedAt: '2026-12-29',
    });
  });

  it('애틀랜타 정적 값 — Standard fare 2.50·30-Day Pass 95, 택시 3.50 은 추정치로 근거 문서를 따로 남긴다 (ADR-116)', () => {
    expect(CITY_CONFIGS.atlanta.staticFares).toEqual({ singleRide: 2.5, monthlyPass: 95, taxiBase: 3.5 });
    expect(CITY_CONFIGS.atlanta).not.toHaveProperty('staticFields');
    expect(CITY_CONFIGS.atlanta.agency).toBe('MARTA');
    expect(CITY_CONFIGS.atlanta.fareUrl).toBe('https://itsmarta.com/ride/how-to-pay/fares-and-transfers');
    expect(CITY_CONFIGS.atlanta.taxiSource).toEqual({
      category: 'transport',
      name: 'Atlanta City Council 택시 요금 인상 안내 (조례 23-O-1235, 2023-06) — 원문은 확인하지 못함 (추정치)',
      url: 'https://citycouncil.atlantaga.gov/Home/Components/News/News/3457/175',
      accessedAt: '2026-12-23',
    });
  });

  it('시카고 정적 값 — L 1회 2.50·30-Day Pass 75, 택시 3.25 는 시 조례 값으로 근거 문서를 따로 남긴다 (ADR-113, ADR-119)', () => {
    expect(CITY_CONFIGS.chicago.staticFares).toEqual({ singleRide: 2.5, monthlyPass: 75, taxiBase: 3.25 });
    expect(CITY_CONFIGS.chicago).not.toHaveProperty('staticFields');
    expect(CITY_CONFIGS.chicago.taxiSource).toEqual({
      category: 'transport',
      name: 'City of Chicago 택시 요금 안내 — 시 조례 9-112-600 (2026-07-01 시행 요금)',
      url: 'https://www.chicago.gov/city/en/depts/bacp/provdrs/vehic/svcs/ridesmartchicago.html',
      accessedAt: '2026-12-28',
      legacyNames: ['City of Chicago 택시 요금 안내 — 2026-07-01 시행 요금표 원문은 확인하지 못함 (추정치)'],
    });
  });

  it('댈러스·오스틴 정적 값 — 대중교통 요금만, 택시는 시 조례·옛 시 자료 (ADR-111)', () => {
    // DART: 1회 = 3-Hour Pass 3, Local Monthly Pass 126, 택시 최대 initial meter drop 3 (조례 32467).
    expect(CITY_CONFIGS.dallas.staticFares).toEqual({ singleRide: 3, monthlyPass: 126, taxiBase: 3 });
    expect(CITY_CONFIGS.dallas.staticFields).toEqual(['singleRide']);
    // CapMetro: Local 1회 1.25, 월 상한 41.25 (2027-01-10 전 요금). 택시 2.50 = 2018 자율화 이전 시 자료 (추정치).
    expect(CITY_CONFIGS.austin.staticFares).toEqual({ singleRide: 1.25, monthlyPass: 41.25, taxiBase: 2.5 });
    expect(CITY_CONFIGS.austin.taxiSource).toEqual({
      category: 'transport',
      name: 'City of Austin 택시 요금 비교표 — 2018년 요금 자율화 이전의 옛 시 자료 (추정치)',
      url: 'https://services.austintexas.gov/edims/document.cfm?id=134536',
      accessedAt: '2026-12-17',
    });
  });

  it('샌프란시스코 정적 값: 성인 "M" Pass 86, Clipper 1회 요금 2.85 (ADR-100)', () => {
    expect(CITY_CONFIGS.sf.staticFares).toEqual({ singleRide: 2.85, monthlyPass: 86, taxiBase: 3.5 });
  });

  it('뉴욕·LA·시애틀 정적 값 (ADR-101)', () => {
    expect(CITY_CONFIGS.nyc.staticFares).toMatchObject({ singleRide: 3, monthlyPass: 150 });
    expect(CITY_CONFIGS.la.staticFares).toMatchObject({ singleRide: 1.75, monthlyPass: 77.14 });
    expect(CITY_CONFIGS.seattle.staticFares).toMatchObject({ singleRide: 3, monthlyPass: 108 });
  });

  it('SOURCE 정의', () => {
    expect(SOURCE.category).toBe('transport');
    expect(SOURCE.name).toContain('MTA');
    expect(SOURCE.name).toContain('LA Metro');
    expect(SOURCE.name).toContain('SFMTA');
    expect(SOURCE.name).toContain('King County Metro');
    expect(SOURCE.name).toContain('MBTA');
    expect(SOURCE.name).toContain('DART');
    expect(SOURCE.name).toContain('CapMetro');
    expect(SOURCE.name).toContain('CTA');
    expect(SOURCE.name).toContain('MARTA');
    expect(SOURCE.name).toContain('WMATA');
    expect(SOURCE.name).toContain('MTS');
  });
});

describe('refresh (integration)', () => {
  let fetchSpy: jest.SpyInstance;

  /** readCity 검증을 통과하는 최소 도시 파일 (createCitySeed 꼴 + 주어진 교통 값). */
  function writeTexasCity(cityId: 'dallas' | 'austin', transport: Record<string, number>): void {
    const config = CITY_CONFIGS[cityId];
    fs.writeFileSync(
      path.join(testDir, 'cities', `${cityId}.json`),
      JSON.stringify({
        id: cityId,
        name: config.name,
        country: config.country,
        currency: config.currency,
        region: config.region,
        lastUpdated: '2026-12-17',
        rent: { share: null, studio: null, oneBed: null, twoBed: null },
        food: { restaurantMeal: 0, cafe: 0, groceries: { milk1L: 0, eggs12: 0, rice1kg: 0, chicken1kg: 0, bread: 0 } },
        transport,
        sources: [{ category: 'transport', name: config.agency, url: config.fareUrl, accessedAt: '2026-12-17' }],
      }),
    );
  }

  beforeEach(() => {
    jest.useRealTimers();
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    jest.useFakeTimers();
  });

  it('useStatic=true: 정적 데이터 사용', async () => {
    const result = await refreshUsTransit({ dryRun: true, useStatic: true, cities: ['nyc'] });

    expect(result.source).toBe('us_transit');
    expect(result.changes.length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  }, 30000);

  it('정상 HTML 응답: 운임 파싱', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => VALID_FARE_HTML,
    });

    const result = await refreshUsTransit({ dryRun: true, cities: ['boston'] });

    expect(result.source).toBe('us_transit');
    const newValue = (field: string) => result.changes.find((c: RefreshChange) => c.field === field)?.newValue;
    expect(newValue('transport.singleRide')).toBe(2.9);
    expect(newValue('transport.monthlyPass')).toBe(132);
    expect(result.warnings).toEqual([]);
  }, 30000);

  it('일반 파서 도시(보스턴): 페이지를 받았는데 값을 못 읽으면 정적 값 + warnings', async () => {
    fetchSpy.mockResolvedValue({ ok: true, status: 200, text: async () => '<html><body><h1>Fares Overview</h1></body></html>' });

    const result = await refreshUsTransit({ dryRun: true, cities: ['boston'] });

    const newValue = (field: string) => result.changes.find((c: RefreshChange) => c.field === field)?.newValue;
    expect(newValue('transport.singleRide')).toBe(CITY_CONFIGS.boston.staticFares.singleRide);
    expect(newValue('transport.monthlyPass')).toBe(CITY_CONFIGS.boston.staticFares.monthlyPass);
    expect(result.warnings).toHaveLength(1);
    expect((result.warnings ?? [])[0]?.reason).toContain('MBTA fare parse failed');
    expect(result.errors).toEqual([]);
  }, 30000);

  it('뉴욕·LA·시애틀: 실제 페이지 발췌에서 추천 값을 읽고 출처 URL 을 요청한다', async () => {
    const pages: Record<string, string> = {
      [CITY_CONFIGS.nyc.fareUrl]: mtaPage(),
      [CITY_CONFIGS.la.fareUrl]: LA_METRO_FARE_HTML,
      [CITY_CONFIGS.seattle.fareUrl]: KING_COUNTY_FARE_HTML,
    };
    fetchSpy.mockImplementation(async (url: string) => ({ ok: true, status: 200, text: async () => pages[url] ?? '' }));
    // 정적 값과 다른 기존 값을 두어, 읽은 값이 changes 에 나타나게 한다.
    for (const cityId of ['nyc', 'la', 'seattle']) {
      fs.writeFileSync(
        path.join(testDir, 'cities', `${cityId}.json`),
        JSON.stringify({ id: cityId, transport: { monthlyPass: 1, singleRide: 1, taxiBase: 1 }, sources: [] }),
      );
    }

    const result = await refreshUsTransit({ dryRun: true, cities: ['nyc', 'la', 'seattle'] });

    const newValue = (cityId: string, field: string) =>
      result.changes.find((c: RefreshChange) => c.cityId === cityId && c.field === field)?.newValue;
    expect(newValue('nyc', 'transport.singleRide')).toBe(3);
    expect(newValue('nyc', 'transport.monthlyPass')).toBe(150);
    expect(newValue('la', 'transport.singleRide')).toBe(1.75);
    expect(newValue('la', 'transport.monthlyPass')).toBe(77.14);
    expect(newValue('seattle', 'transport.singleRide')).toBe(3);
    expect(newValue('seattle', 'transport.monthlyPass')).toBe(108);
    expect(result.warnings).toEqual([]);
    expect(CITY_CONFIGS.nyc.fareUrl).toBe('https://www.mta.info/fares-tolls/subway-bus');
    expect(CITY_CONFIGS.la.fareUrl).toBe('https://www.metro.net/fares/fare-capping/');
    expect(CITY_CONFIGS.seattle.fareUrl).toBe('https://kingcounty.gov/en/dept/metro/fares-and-payment/prices');
  }, 30000);

  it('뉴욕·LA·시애틀: 문구가 서로 맞지 않거나 범위를 벗어나면 그 필드는 정적 값 + warnings', async () => {
    const pages: Record<string, string> = {
      [CITY_CONFIGS.nyc.fareUrl]: mtaPage({ weekCap: '$36', periodCap: '$35' }),
      [CITY_CONFIGS.la.fareUrl]: laMetroPage(laMetroRegular({ sevenDayCap: '$180' }), LA_METRO_DISCOUNT_HTML),
      [CITY_CONFIGS.seattle.fareUrl]: kingCountyPage(KING_COUNTY_REDUCED, KING_COUNTY_VANPOOL_COMMENT),
    };
    fetchSpy.mockImplementation(async (url: string) => ({ ok: true, status: 200, text: async () => pages[url] ?? '' }));

    const result = await refreshUsTransit({ dryRun: true, cities: ['nyc', 'la', 'seattle'] });

    const newValue = (cityId: string, field: string) =>
      result.changes.find((c: RefreshChange) => c.cityId === cityId && c.field === field)?.newValue;
    for (const cityId of ['nyc', 'la', 'seattle'] as const) {
      expect(newValue(cityId, 'transport.singleRide')).toBe(CITY_CONFIGS[cityId].staticFares.singleRide);
      expect(newValue(cityId, 'transport.monthlyPass')).toBe(CITY_CONFIGS[cityId].staticFares.monthlyPass);
    }
    expect((result.warnings ?? []).map((w: { cityId?: string; reason: string }) => [w.cityId, w.reason])).toEqual([
      ['nyc', 'MTA fare parse failed (singleRide=3, monthlyPass=none), using static fallback'],
      ['la', 'LA Metro fare parse failed (singleRide=1.75, monthlyPass=none), using static fallback'],
      ['seattle', 'King County Metro fare parse failed (singleRide=none, monthlyPass=none), using static fallback'],
    ]);
    expect(result.errors).toEqual([]);
  }, 30000);

  it('뉴욕: MTA 가 403 으로 막으면 정적 값 + warnings', async () => {
    fetchSpy.mockResolvedValue({ ok: false, status: 403, text: async () => 'Access Denied' });

    const result = await refreshUsTransit({ dryRun: true, cities: ['nyc'] });

    const newValue = (field: string) => result.changes.find((c: RefreshChange) => c.field === field)?.newValue;
    expect(newValue('transport.singleRide')).toBe(3);
    expect(newValue('transport.monthlyPass')).toBe(150);
    expect((result.warnings ?? [])[0]?.reason).toContain('MTA fare fetch failed, using static fallback');
    expect((result.warnings ?? [])[0]?.reason).toContain('403');
    expect(result.errors).toEqual([]);
  }, 30000);

  it('댈러스·오스틴: 페이지에서 읽고, 댈러스 1회(3-Hour Pass)는 정적 값이어도 warnings 없음 (ADR-111)', async () => {
    const pages: Record<string, string> = {
      [CITY_CONFIGS.dallas.fareUrl]: dartPage(),
      [CITY_CONFIGS.austin.fareUrl]: CAPMETRO_FARE_HTML,
    };
    fetchSpy.mockImplementation(async (url: string) => ({ ok: true, status: 200, text: async () => pages[url] ?? '' }));
    // 정적 값과 다른 기존 값을 두어, 읽은 값이 changes 에 나타나게 한다.
    writeTexasCity('dallas', { monthlyPass: 1, singleRide: 1, taxiBase: 1 });
    writeTexasCity('austin', { monthlyPass: 1, singleRide: 1, taxiBase: 1 });

    const result = await refreshUsTransit({ dryRun: true, cities: ['dallas', 'austin'] });

    const newValue = (cityId: string, field: string) =>
      result.changes.find((c: RefreshChange) => c.cityId === cityId && c.field === field)?.newValue;
    expect(newValue('dallas', 'transport.singleRide')).toBe(3);
    expect(newValue('dallas', 'transport.monthlyPass')).toBe(126);
    expect(newValue('austin', 'transport.singleRide')).toBe(1.25);
    expect(newValue('austin', 'transport.monthlyPass')).toBe(41.25);
    expect(result.warnings).toEqual([]);
    expect(result.errors).toEqual([]);
    expect(CITY_CONFIGS.dallas.fareUrl).toBe('https://www.dart.org/fare/general-fares-and-overview/fares/cost-calculator');
    expect(CITY_CONFIGS.austin.fareUrl).toBe('https://www.capmetro.org/fare/general-fares-overview/fares');
  }, 30000);

  it('댈러스: 월 정기권을 못 읽으면 정적 값 + warnings (1회는 따지지 않음)', async () => {
    fetchSpy.mockResolvedValue({ ok: true, status: 200, text: async () => '<html><body><app-root></app-root></body></html>' });

    const result = await refreshUsTransit({ dryRun: true, cities: ['dallas'] });

    expect((result.warnings ?? []).map((w: { reason: string }) => w.reason)).toEqual([
      'DART fare parse failed (singleRide=none, monthlyPass=none), using static fallback',
    ]);
  }, 30000);

  it('오스틴: 인상 뒤 페이지면 기존 값 대비 changes 로 새 요금을 낸다', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => capMetroPage(capMetroLocal('$1.50', '$49.50'), CAPMETRO_OTHER_FARES),
    });
    writeTexasCity('austin', { monthlyPass: 41.25, singleRide: 1.25, taxiBase: 2.5 });

    const result = await refreshUsTransit({ dryRun: true, cities: ['austin'] });

    expect(result.changes).toEqual([
      expect.objectContaining({ field: 'transport.singleRide', oldValue: 1.25, newValue: 1.5 }),
      expect.objectContaining({ field: 'transport.monthlyPass', oldValue: 41.25, newValue: 49.5 }),
    ]);
    expect(result.warnings).toEqual([]);
  }, 30000);

  it('오스틴: 택시 근거 문서를 교통 출처에 함께 남기고 접속일은 확인한 날로 고정 (ADR-111)', async () => {
    const result = await refreshUsTransit({ useStatic: true, cities: ['austin'] });

    expect(result.cities).toEqual(['austin']);
    const written = JSON.parse(fs.readFileSync(path.join(testDir, 'cities', 'austin.json'), 'utf-8'));
    const today = new Date().toISOString().slice(0, 10);
    expect(written.transport).toEqual({ monthlyPass: 41.25, singleRide: 1.25, taxiBase: 2.5 });
    expect(written.sources).toEqual([
      { category: 'transport', name: 'CapMetro', url: CITY_CONFIGS.austin.fareUrl, accessedAt: today },
      { ...CITY_CONFIGS.austin.taxiSource },
    ]);
  }, 30000);

  it('애틀랜타: MARTA 페이지에서 1회·월 정기권을 읽고 warnings 없음 (ADR-116)', async () => {
    fetchSpy.mockResolvedValue({ ok: true, status: 200, text: async () => martaPage() });

    const result = await refreshUsTransit({ dryRun: true, cities: ['atlanta'] });

    const newValue = (field: string) => result.changes.find((c: RefreshChange) => c.field === field)?.newValue;
    expect(newValue('transport.singleRide')).toBe(2.5);
    expect(newValue('transport.monthlyPass')).toBe(95);
    expect(newValue('transport.taxiBase')).toBe(3.5);
    expect(result.warnings).toEqual([]);
    expect(result.errors).toEqual([]);
    expect(String(fetchSpy.mock.calls[0]?.[0])).toBe('https://itsmarta.com/ride/how-to-pay/fares-and-transfers');
  }, 30000);

  it('애틀랜타: 1회 요금을 못 읽으면 정적 값 + warnings', async () => {
    fetchSpy.mockResolvedValue({ ok: true, status: 200, text: async () => martaPage('See fare chart') });

    const result = await refreshUsTransit({ dryRun: true, cities: ['atlanta'] });

    expect((result.warnings ?? []).map((w: { reason: string }) => w.reason)).toEqual([
      'MARTA fare parse failed (singleRide=none, monthlyPass=95), using static fallback',
    ]);
    expect(result.changes.find((c: RefreshChange) => c.field === 'transport.singleRide')?.newValue).toBe(2.5);
  }, 30000);

  it('애틀랜타: 택시 근거 문서(시의회 안내, 추정치)를 교통 출처에 함께 남기고 접속일은 확인한 날로 고정 (ADR-116)', async () => {
    const result = await refreshUsTransit({ useStatic: true, cities: ['atlanta'] });

    expect(result.cities).toEqual(['atlanta']);
    const written = JSON.parse(fs.readFileSync(path.join(testDir, 'cities', 'atlanta.json'), 'utf-8'));
    const today = new Date().toISOString().slice(0, 10);
    expect(written.transport).toEqual({ singleRide: 2.5, monthlyPass: 95, taxiBase: 3.5 });
    expect(written.sources).toEqual([
      { category: 'transport', name: 'MARTA', url: 'https://itsmarta.com/ride/how-to-pay/fares-and-transfers', accessedAt: today },
      { ...CITY_CONFIGS.atlanta.taxiSource },
    ]);
  }, 30000);

  it('워싱턴 DC·샌디에이고: WMATA·MTS 페이지에서 1회·월 정기권을 읽고 warnings 없음 (ADR-120)', async () => {
    fetchSpy.mockImplementation(async (url: unknown) => ({
      ok: true,
      status: 200,
      text: async () => (String(url).includes('wmata.com') ? wmataPage() : mtsPage()),
    }));

    const result = await refreshUsTransit({ dryRun: true, cities: ['dc', 'sandiego'] });

    const newValue = (cityId: string, field: string) =>
      result.changes.find((c: RefreshChange) => c.cityId === cityId && c.field === field)?.newValue;
    expect(newValue('dc', 'transport.singleRide')).toBe(2.25);
    expect(newValue('dc', 'transport.monthlyPass')).toBe(72);
    expect(newValue('dc', 'transport.taxiBase')).toBe(4);
    expect(newValue('sandiego', 'transport.singleRide')).toBe(3);
    expect(newValue('sandiego', 'transport.monthlyPass')).toBe(85);
    expect(newValue('sandiego', 'transport.taxiBase')).toBe(4);
    expect(result.warnings).toEqual([]);
    expect(result.errors).toEqual([]);
    expect(fetchSpy.mock.calls.map((call) => String(call[0]))).toEqual([
      'https://www.wmata.com/pay/pay-passes.html',
      'https://www.sdmts.com/fares/fare-chart',
    ]);
  }, 30000);

  it('워싱턴 DC·샌디에이고: 월 정기권을 못 읽으면 정적 값 + warnings', async () => {
    fetchSpy.mockImplementation(async (url: unknown) => ({
      ok: true,
      status: 200,
      text: async () => (String(url).includes('wmata.com') ? wmataPage('$2.25', 'Varies') : mtsPage('$3', 'See PRONTO')),
    }));

    const result = await refreshUsTransit({ dryRun: true, cities: ['dc', 'sandiego'] });

    expect((result.warnings ?? []).map((w: { cityId: string; reason: string }) => [w.cityId, w.reason])).toEqual([
      ['dc', 'WMATA fare parse failed (singleRide=2.25, monthlyPass=none), using static fallback'],
      ['sandiego', 'MTS fare parse failed (singleRide=3, monthlyPass=none), using static fallback'],
    ]);
    expect(result.changes.find((c: RefreshChange) => c.cityId === 'dc' && c.field === 'transport.monthlyPass')?.newValue).toBe(72);
    expect(result.changes.find((c: RefreshChange) => c.cityId === 'sandiego' && c.field === 'transport.monthlyPass')?.newValue).toBe(85);
  }, 30000);

  it('워싱턴 DC·샌디에이고: 택시 근거 문서(DFHV 안내·MTS 공고)를 교통 출처에 함께 남기고 접속일은 확인한 날로 고정 (ADR-120)', async () => {
    const result = await refreshUsTransit({ useStatic: true, cities: ['dc', 'sandiego'] });

    expect(result.cities).toEqual(['dc', 'sandiego']);
    const today = new Date().toISOString().slice(0, 10);
    const dc = JSON.parse(fs.readFileSync(path.join(testDir, 'cities', 'dc.json'), 'utf-8'));
    expect(dc.transport).toEqual({ singleRide: 2.25, monthlyPass: 72, taxiBase: 4 });
    expect(dc.sources).toEqual([
      { category: 'transport', name: 'WMATA', url: 'https://www.wmata.com/pay/pay-passes.html', accessedAt: today },
      { ...CITY_CONFIGS.dc.taxiSource },
    ]);
    const sandiego = JSON.parse(fs.readFileSync(path.join(testDir, 'cities', 'sandiego.json'), 'utf-8'));
    expect(sandiego.transport).toEqual({ singleRide: 3, monthlyPass: 85, taxiBase: 4 });
    expect(sandiego.sources).toEqual([
      { category: 'transport', name: 'MTS', url: 'https://www.sdmts.com/fares/fare-chart', accessedAt: today },
      { ...CITY_CONFIGS.sandiego.taxiSource },
    ]);
  }, 30000);

  it('시카고: CTA 페이지에서 1회·월 정기권을 읽고 warnings 없음 (ADR-113)', async () => {
    fetchSpy.mockResolvedValue({ ok: true, status: 200, text: async () => ctaPage() });

    const result = await refreshUsTransit({ dryRun: true, cities: ['chicago'] });

    const newValue = (field: string) => result.changes.find((c: RefreshChange) => c.field === field)?.newValue;
    expect(newValue('transport.singleRide')).toBe(2.5);
    expect(newValue('transport.monthlyPass')).toBe(75);
    expect(newValue('transport.taxiBase')).toBe(3.25);
    expect(result.warnings).toEqual([]);
    expect(result.errors).toEqual([]);
    expect(String(fetchSpy.mock.calls[0]?.[0])).toBe('https://www.transitchicago.com/fares/');
  }, 30000);

  it('시카고: 요금 인상 뒤 페이지면 새 값을 읽는다', async () => {
    fetchSpy.mockResolvedValue({ ok: true, status: 200, text: async () => ctaPage('$2.75 *', '85') });

    const result = await refreshUsTransit({ dryRun: true, cities: ['chicago'] });

    const newValue = (field: string) => result.changes.find((c: RefreshChange) => c.field === field)?.newValue;
    expect(newValue('transport.singleRide')).toBe(2.75);
    expect(newValue('transport.monthlyPass')).toBe(85);
    expect(result.warnings).toEqual([]);
  }, 30000);

  it('시카고: 월 정기권을 못 읽으면 정적 값 + warnings', async () => {
    fetchSpy.mockResolvedValue({ ok: true, status: 200, text: async () => ctaPage(undefined, 'Sold out') });

    const result = await refreshUsTransit({ dryRun: true, cities: ['chicago'] });

    expect((result.warnings ?? []).map((w: { reason: string }) => w.reason)).toEqual([
      'CTA fare parse failed (singleRide=2.5, monthlyPass=none), using static fallback',
    ]);
    expect(result.changes.find((c: RefreshChange) => c.field === 'transport.monthlyPass')?.newValue).toBe(75);
  }, 30000);

  it('시카고: 택시 근거 문서(시 안내 페이지, 조례 값)를 교통 출처에 함께 남기고 접속일은 확인한 날로 고정 (ADR-113, ADR-119)', async () => {
    const result = await refreshUsTransit({ useStatic: true, cities: ['chicago'] });

    expect(result.cities).toEqual(['chicago']);
    const written = JSON.parse(fs.readFileSync(path.join(testDir, 'cities', 'chicago.json'), 'utf-8'));
    const today = new Date().toISOString().slice(0, 10);
    expect(written.transport).toEqual({ singleRide: 2.5, monthlyPass: 75, taxiBase: 3.25 });
    // legacyNames 는 데이터에 기록되지 않는다.
    const { legacyNames: _legacyNames, ...taxiEntry } = CITY_CONFIGS.chicago.taxiSource;
    expect(written.sources).toEqual([
      { category: 'transport', name: 'CTA', url: 'https://www.transitchicago.com/fares/', accessedAt: today },
      taxiEntry,
    ]);
  }, 30000);

  it('시카고: 값 변동 0 + 택시 근거 문서의 구 이름 잔존 → 한 번 써서 이름만 이전, 재실행은 no-op (ADR-070, ADR-119)', async () => {
    const config = CITY_CONFIGS.chicago;
    const cityPath = path.join(testDir, 'cities', 'chicago.json');
    const legacyName = 'City of Chicago 택시 요금 안내 — 2026-07-01 시행 요금표 원문은 확인하지 못함 (추정치)';
    const existing = {
      id: 'chicago',
      name: config.name,
      country: config.country,
      currency: config.currency,
      region: config.region,
      lastUpdated: '2026-12-22',
      rent: { share: null, studio: null, oneBed: null, twoBed: null },
      food: { restaurantMeal: 0, cafe: 0, groceries: { milk1L: 0, eggs12: 0, rice1kg: 0, chicken1kg: 0, bread: 0 } },
      transport: { singleRide: 2.5, monthlyPass: 75, taxiBase: 3.25 },
      sources: [
        { category: 'transport', name: 'CTA', url: config.fareUrl, accessedAt: '2026-12-21' },
        { category: 'transport', name: legacyName, url: config.taxiSource.url, accessedAt: '2026-12-21' },
      ],
    };
    fs.writeFileSync(cityPath, JSON.stringify(existing));

    // dryRun: 이전할 도시로 잡되 파일은 쓰지 않는다.
    const dry = await refreshUsTransit({ dryRun: true, useStatic: true, cities: ['chicago'] });
    expect(dry.cities).toEqual(['chicago']);
    expect(dry.changes).toEqual([]);
    expect(JSON.parse(fs.readFileSync(cityPath, 'utf-8'))).toEqual(existing);

    const first = await refreshUsTransit({ useStatic: true, cities: ['chicago'] });
    expect(first.cities).toEqual(['chicago']);
    expect(first.changes).toEqual([]);
    const written = JSON.parse(fs.readFileSync(cityPath, 'utf-8'));
    const today = new Date().toISOString().slice(0, 10);
    expect(written.transport).toEqual(existing.transport);
    expect(written.sources).toEqual([
      { category: 'transport', name: 'CTA', url: config.fareUrl, accessedAt: today },
      { category: 'transport', name: config.taxiSource.name, url: config.taxiSource.url, accessedAt: config.taxiSource.accessedAt },
    ]);

    const second = await refreshUsTransit({ useStatic: true, cities: ['chicago'] });
    expect(second.cities).toEqual([]);
    expect(JSON.parse(fs.readFileSync(cityPath, 'utf-8'))).toEqual(written);
  }, 30000);

  it('댈러스: 교통 출처는 DART 하나 (택시 근거는 코드 주석·ADR)', async () => {
    await refreshUsTransit({ useStatic: true, cities: ['dallas'] });

    const written = JSON.parse(fs.readFileSync(path.join(testDir, 'cities', 'dallas.json'), 'utf-8'));
    expect(written.sources.map((s: { name: string }) => s.name)).toEqual(['DART']);
  }, 30000);

  it('샌프란시스코: SFMTA 페이지에서 성인 요금을 읽는다 (할인 정기권 43 아님)', async () => {
    fetchSpy.mockResolvedValue({ ok: true, status: 200, text: async () => SFMTA_FARE_HTML });

    const result = await refreshUsTransit({ dryRun: true, cities: ['sf'] });

    const newValue = (field: string) => result.changes.find((c: RefreshChange) => c.field === field)?.newValue;
    expect(newValue('transport.monthlyPass')).toBe(86);
    expect(newValue('transport.singleRide')).toBe(2.85);
    expect(result.warnings).toEqual([]);
  }, 30000);

  it('샌프란시스코: 페이지를 받았는데 값을 못 읽으면 정적 값 + warnings', async () => {
    fetchSpy.mockResolvedValue({ ok: true, status: 200, text: async () => sfmtaPage(SFMTA_OTHER_PRODUCTS) });

    const result = await refreshUsTransit({ dryRun: true, cities: ['sf'] });

    const newValue = (field: string) => result.changes.find((c: RefreshChange) => c.field === field)?.newValue;
    expect(newValue('transport.monthlyPass')).toBe(CITY_CONFIGS.sf.staticFares.monthlyPass);
    expect(newValue('transport.singleRide')).toBe(CITY_CONFIGS.sf.staticFares.singleRide);
    expect((result.warnings ?? [])[0]?.reason).toContain('SFMTA fare parse failed');
    expect(result.errors).toEqual([]);
  }, 30000);

  it('dryRun=true: 파일 미갱신', async () => {
    await refreshUsTransit({ dryRun: true, useStatic: true, cities: ['nyc'] });

    const nycPath = path.join(testDir, 'cities', 'nyc.json');
    expect(fs.existsSync(nycPath)).toBe(false);
  }, 30000);

  it('fetch 실패: 정적 fallback + warnings (errors 는 비어 있음)', async () => {
    fetchSpy.mockRejectedValue(new Error('Network error'));

    const result = await refreshUsTransit({ dryRun: true, cities: ['nyc'] });

    expect((result.warnings ?? []).length).toBeGreaterThan(0);
    expect((result.warnings ?? [])[0]?.reason).toContain('static fallback');
    expect(result.errors).toEqual([]);
    expect(result.changes.length).toBeGreaterThan(0);
  }, 30000);

  it('빈 HTML 응답: 정적 fallback 사용', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '',
    });

    const result = await refreshUsTransit({ dryRun: true, cities: ['nyc'] });

    const singleRideChange = result.changes.find((c: RefreshChange) => c.field === 'transport.singleRide');
    expect(singleRideChange?.newValue).toBe(CITY_CONFIGS.nyc.staticFares.singleRide);
    expect((result.warnings ?? [])[0]?.reason).toContain('MTA fare parse failed');
  }, 30000);

  it('11개 도시 모두 갱신', async () => {
    const result = await refreshUsTransit({ dryRun: true, useStatic: true });

    expect(result.cities).toHaveLength(11);
    expect(result.cities).toContain('dc');
    expect(result.cities).toContain('sandiego');
    expect(result.cities).toContain('atlanta');
    expect(result.cities).toContain('chicago');
    expect(result.cities).toContain('dallas');
    expect(result.cities).toContain('austin');
    expect(result.cities).toContain('nyc');
    expect(result.cities).toContain('la');
    expect(result.cities).toContain('sf');
    expect(result.cities).toContain('seattle');
    expect(result.cities).toContain('boston');
  }, 30000);

  it('기존 데이터 대비 changes 계산', async () => {
    const existingData = {
      id: 'nyc',
      name: { ko: '뉴욕', en: 'New York' },
      country: 'US',
      currency: 'USD',
      region: 'na',
      lastUpdated: '2026-04-01',
      rent: { share: 1300, studio: 2000, oneBed: 2500, twoBed: 3200 },
      food: { restaurantMeal: 20, cafe: 6, groceries: { milk1L: 4, eggs12: 4, rice1kg: 3.5, chicken1kg: 10, bread: 3.5 } },
      transport: { monthlyPass: 120, singleRide: 2.75, taxiBase: 2.50 },
      sources: [{ category: 'transport', name: 'MTA', url: 'https://mta.info/', accessedAt: '2026-04-01' }],
    };
    fs.writeFileSync(
      path.join(testDir, 'cities', 'nyc.json'),
      JSON.stringify(existingData),
    );

    const result = await refreshUsTransit({ dryRun: true, useStatic: true, cities: ['nyc'] });

    expect(result.changes.length).toBeGreaterThan(0);
    const monthlyChange = result.changes.find((c: RefreshChange) => c.field === 'transport.monthlyPass');
    expect(monthlyChange).toBeDefined();
    expect(typeof monthlyChange?.pctChange).toBe('number');
  }, 30000);

  it('반환 객체 구조: RefreshResult', async () => {
    const result = await refreshUsTransit({ dryRun: true, useStatic: true, cities: ['nyc'] });

    expect(result).toHaveProperty('source');
    expect(result).toHaveProperty('cities');
    expect(result).toHaveProperty('fields');
    expect(result).toHaveProperty('changes');
    expect(result).toHaveProperty('errors');
    expect(Array.isArray(result.cities)).toBe(true);
    expect(Array.isArray(result.fields)).toBe(true);
    expect(Array.isArray(result.changes)).toBe(true);
    expect(Array.isArray(result.errors)).toBe(true);
  }, 30000);
});
