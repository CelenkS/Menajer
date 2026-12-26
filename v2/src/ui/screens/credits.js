// Yapımcılar ve lisanslar: data sources, sound recordings, fonts and in-house art, with their licences.
import { h, btn, panel, pageHead } from '../ds/ui.js';
import { sel } from '../port.js';
import { register } from '../router.js';

const BY = [
  ['Crowd - Applause - Clapping', 'GregorQuendel'],
  ['Cambuur_Utrech1', 'escortmarius'],
  ['Football-crowd-near-miss-from-freekick', 'paulw2k'],
  ['Football-match_Cheering_Large-crowd_Ambience', 'Dan_AudioFile'],
];
// Required MIT notice for the match analysis view (T3: overlay ideas follow the pitch-replay project; our code is an independent JavaScript implementation).
const MIT = 'MIT License. Copyright (c) 2026 Sujar Henry. Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.';
const CC0 = ['itmightgetloud (Millerntor stat ambiyansı)', 'Vogyik', 'huubjeroen', 'D.jones', 'FoolBoyMedia', 'kyles', 'felix.blume', 'Urkki69', 'HowardV', 'NeoSpica',
  'AxelTheCocker02', 'elise_admina', 'zedkah', 'ShangusBurger', 'mrrap4food', 'Rosa-Orenes256', 'SpliceSound', 'musita182', 'bittermelonheart'];

function credits() {
  const inGame = sel.active();
  return h('div', { class: ['set', !inGame && 'set--bare'] },
    !inGame ? h('div', { class: 'set-top' }, btn('Başlangıç', { kind: 'quiet', icon: 'back', href: '#/baslangic' })) : null,
    pageHead({ title: 'Yapımcılar ve lisanslar', sub: 'Oyunda kullanılan veri, ses, yazı tipi ve görsellerin kaynakları' }),
    h('div', { class: 'set-grid cr' },
      panel('Kulüpler ve turnuvalar', {},
        h('p', { class: 't-prose' }, 'Sanal dünyadaki kulüpler, oyuncular ve teknik adamlar her kariyerde yeniden üretilir ve kurgusaldır; gerçek kişi ve kurumlarla benzerlikleri tesadüftür.'),
        h('p', { class: 't-prose' }, 'Gerçek takımlar modunda kulüp adları kullanılır, ancak armalar ve formalar oyunun kendi üreticisiyle çizilir. Lisanslı turnuva adı, logo ya da arma yoktur.')),
      panel('Veri', {},
        h('p', { class: 't-prose' }, 'Gerçek takımlar modunda oyuncu değerleri ve kadro bilgileri ', h('b', null, 'transfermarkt-datasets'), ' açık veri kümesinden (CC0 1.0, kamu malı) ayarlanmıştır. Özellik puanları oyunun kendi modeliyle hesaplanır.')),
      panel('Sesler', {},
        h('p', { class: 't-prose' }, 'Stadyum ve tribün sesleri Freesound topluluğunun kayıtlarından derlenmiştir.'),
        h('h3', { class: 't-s cr-h' }, 'CC BY 4.0 (atıf gerekir)'),
        h('ul', { class: 'cr-list' }, BY.map(([t, a]) => h('li', null, h('span', null, `“${t}”`), h('small', null, a)))),
        h('h3', { class: 't-s cr-h' }, 'CC0 1.0 (kamu malı)'),
        h('p', { class: 'cr-names' }, CC0.join(', '))),
      panel('Yazı tipleri', {},
        h('ul', { class: 'cr-list' },
          h('li', null, h('span', null, 'Sofia Sans, Sofia Sans Semi Condensed, Condensed, Extra Condensed'), h('small', null, 'Lettersoup (The Sofia Sans Project Authors), SIL Open Font License 1.1')),
          h('li', null, h('span', null, 'Newsreader'), h('small', null, 'Production Type (The Newsreader Project Authors), SIL Open Font License 1.1')),
          h('li', null, h('span', null, 'Source Serif 4'), h('small', null, 'Adobe (Frank Grießhammer), SIL Open Font License 1.1')),
          h('li', null, h('span', null, 'Instrument Sans'), h('small', null, 'The Instrument Sans Project Authors, SIL Open Font License 1.1')),
        ),
        h('p', { class: 't-s mu' }, 'Lisans metinleri: assets/fonts/OFL-SofiaSans.txt, OFL-Newsreader.txt, OFL-SourceSerif4.txt ve OFL-InstrumentSans.txt.')),
      panel('Yazılım', {},
        h('p', { class: 't-prose' }, 'Maç analiz görünümü fikirleri: ', h('b', null, 'pitch-replay'), ' (MIT lisansı), Sujar Henry. Oyundaki kod bağımsız bir JavaScript uygulamasıdır; katman seti o projeyi yakından izlediği için lisans metni aşağıdadır.'),
        h('details', { class: 'cr-lic' }, h('summary', null, 'MIT lisans metni'), h('p', { class: 't-s mu' }, MIT)),
        h('p', { class: 't-prose' }, 'Canlı maçta oyuncu hareketi (yönelme, varış, ayrışma, takip): ', h('b', null, 'Yuka'), ' 0.7.8 (MIT lisansı), Yuka authors. Lisans metni: vendor/yuka/LICENSE.')),
      panel('Görseller', {},
        h('p', { class: 't-prose' }, 'Logo, simgeler, arma ve portre üreticileri, maç sahası çizimleri ve sinematik sahneler (soyunma odası, görüşme odası, yeni transfer tanıtımı) bu oyun için stüdyo içinde hazırlanmıştır. Sahneler Blender ile işlenmiş, kulüp renkleri oyun sırasında uygulanır.'))));
}

register({ id: 'credits', path: 'lisanslar', section: '', title: 'Yapımcılar ve lisanslar', render: credits, needsWorld: false, noShell: () => !sel.active() });
