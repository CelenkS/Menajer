// Menajer 26 — extra Turkish script lines registered into Script.data by the career layer (T4).
// Fills the gaps found against src/text/script-tr.js: a player unhappy about playing time, losing and winning runs that
// continue, the week after a big result or a late winner, an injury crisis after a result, winning under board pressure,
// transfer talk after a match, and the manager job market (vacancies, shortlists, rumours linking managers to jobs).
// Effects use the Script effect DSL (team/board/fans/media/harmony/rival/pl/risk/fine, ?flag clauses). Every answer
// has a cost somewhere: there is no answer that is best in every situation.
import { S } from './text.js';
import { PRE3, POST3, FANS3 } from './lines3-tr.js';

const PRE = {

  // ---- generic pre-match pools (low weight: used when no stronger story exists; many phrasings so a season never repeats)

  taktikSorusu: { w: 16, qs: [
    { q: ['Son haftalarda dizilişte değişiklikler yaptınız. Yarın hangi sistemle çıkacaksınız?',
      'Orta saha üçlüsünde bir arayış var gibi. Doğru kombinasyonu buldunuz mu?',
      'Rakip önde baskı yapan bir takım. Topu geriden çıkarmakta ısrar edecek misiniz?',
      'Takımınız son maçlarda daha çok kontra atakla gol buldu. Bu bilinçli bir tercih mi?',
      'Duran toplardan yediğiniz goller konuşuluyor. Bu hafta özel bir çalışma yaptınız mı?',
      'Forvet hattında tek santrfor mu, iki forvet mi? Taraftar merak ediyor.',
      'Bekleriniz hücuma çok katılıyor, arkada boşluk kalıyor. Bu riski göze alıyor musunuz?',
      'Yarın topa sahip olan taraf siz mi olacaksınız, yoksa rakibi mi bekleyeceksiniz?'],
    a: [['Sistem bir araç, amaç değil. Yarın rakibe göre küçük ayarlar yapacağız.', 'Taktik', 'board+2 team+1'],
      ['Doğru dengeyi bulduğumuzu düşünüyorum. Antrenmanlarda bunun karşılığını görüyorum.', 'Özgüvenli', 'team+2 media+1'],
      ['Kimliğimizden vazgeçmeyeceğiz. Hata yapsak da topla oynamaya devam edeceğiz.', 'İnatçı', 'fans+2 team+1 board-1 risk+1'],
      ['Bu bir gizli bilgi sayılır. Yarın on beş dakikada anlarsınız.', 'Esprili', 'media+2 rival+1'],
      ['Haklısınız, duran toplarda sorunumuz var ve bunun üzerinde çok çalıştık.', 'Dürüst', 'board+2 media+1 team-1']] }] },

  macOnemi: { w: 14, qs: [
    { q: ['Yarınki maçı sezonun en önemli maçlarından biri olarak görüyor musunuz?',
      'Bu hafta kazanmanın size ne kazandıracağını düşünüyorsunuz?',
      'Bu maçın puan tablosuna etkisi büyük olabilir. Oyuncular bunun farkında mı?',
      'Taraftar bu maçı bir dönüm noktası olarak görüyor. Siz de öyle mi görüyorsunuz?',
      'Bir galibiyet takımın havasını tamamen değiştirebilir mi?',
      'Yarın kaybetmek gibi bir lüksünüz var mı?'],
    a: [['Önemli maç diye bir şey yok; her maç üç puan. Ama bu haftanın havası başka, saklamayacağım.', 'Dürüst', 'team+2 media+1'],
      ['Oyuncular farkında. Fazla baskı yüklememek de benim işim.', 'Koruyucu', 'team+3 board-1'],
      ['Kazanırsak çok şey değişir, kaybedersek dünyanın sonu değil. Dengeyi korumalıyız.', 'Sakin', 'board+2 fans-1'],
      ['Kaybetme lüksümüz hiçbir maçta yok. Bu kulübün forması bunu gerektirir.', 'Talepkâr', 'fans+3 board+1 team-1'],
      ['Bu maçtan sonra kimin ne olduğu daha net görülecek.', 'İddialı', 'fans+2 team+1 rival+1 risk+1']] }] },
  haftaninGundemi: { w: 12, qs: [
    { q: ['Bu hafta antrenmanlarda sizi en çok sevindiren ne oldu?',
      'Hafta boyunca takımın havası nasıldı?',
      'Bu hafta soyunma odasında öne çıkan bir isim var mı?',
      'Hafta içinde yönetimle bir araya geldiniz mi? Neler konuşuldu?',
      'Bu hafta altyapıdan antrenmanlara katılan gençler oldu mu?',
      'Taraftarlar antrenmanı izlemeye geldi. Bu oyunculara nasıl yansıdı?',
      'Bu maçın hazırlık süreci diğerlerinden farklı mıydı?',
      'Rakibi izlerken sizi en çok şaşırtan ne oldu?',
      'Oyunculara bu hafta en çok neyi tekrar ettiniz?',
      'Bu haftanın sloganı ne olurdu?'],
    a: [['Takımın enerjisi çok iyiydi. Antrenmanda maç gibi mücadele ettiler.', 'Pozitif', 'team+2 media+1'],
      ['Bazı günler istediğim yoğunluğu görmedim, bunu oyunculara da söyledim.', 'Talepkâr', 'board+2 team-1'],
      ['Gençlerden birkaçı göz doldurdu. Onları yakından takip ediyorum.', 'Gençlere güvenen', 'fans+2 team+1 board-1'],
      ['Yönetimle her hafta konuşuyoruz; aynı şeyleri istiyoruz.', 'Uyumlu', 'board+3 media-1'],
      ['Hafta normaldi. Sürpriz yok, plan var.', 'Kısa', 'board+1 media-1']] }] },
  rakipAnalizi: { w: 22, qs: [
    { q: ['{rakip} hakkında ne düşünüyorsunuz? Sizi en çok hangi yönleri endişelendiriyor?',
      '{rakip} son maçlarında çok gol buldu. Savunmada özel bir önlem aldınız mı?',
      '{rakip:ın} kanat oyuncuları çok hızlı. Beklerinize özel bir görev verdiniz mi?',
      '{rakipHoca} takımına çok net bir kimlik kazandırdı. Onları nasıl durduracaksınız?',
      'Kâğıt üzerinde {rakip} daha zayıf görünüyor. Bu bir tuzak mı?',
      '{rakip:ın} duran toplarda çok etkili olduğu biliniyor. Bu hafta bunun üzerinde çalıştınız mı?'],
    a: [['İyi bir takım, iyi çalışılmış bir takım. Ama kendi oyunumuzu oynarsak sorun yaşamayız.', 'Dengeli', 'team+2 board+1'],
      ['Zayıf noktalarını gördük. Detayı yarın sahada göreceksiniz, bugün burada değil.', 'Kapalı', 'team+1 media-1 rival+1'],
      ['Ligde kolay maç yok. Bunu söylemek klişe ama her hafta doğruluğunu görüyoruz.', 'Temkinli', 'board+2 fans-1'],
      ['Onlar bizi düşünsün. Biz kendi işimize bakıyoruz.', 'Özgüvenli', 'team+3 fans+2 rival+2 risk+1; ?underdog: board-2'],
      ['{rakipHoca} saygı duyduğum bir meslektaşım. Ama yarın dostluk doksan dakika ara verecek.', 'Saygılı', 'media+2 team+1']] },
    { q: ['{rakip} karşısında geçmişte zorlandınız. Bu kez farklı olan ne?',
      'Son karşılaşmalarda {rakip} hep zor bir rakip oldu. Psikolojik bir üstünlükleri var mı?',
      'Bu maç sezonun kırılma noktalarından biri olabilir mi?'],
    a: [['Geçmiş geçmişte kaldı. Bu takımın hafızası yeni sayfalarla dolacak.', 'Kararlı', 'team+3 fans+1'],
      ['Psikolojik üstünlük kâğıt üstünde olur. Sahada bunu kimse taşımıyor.', 'Net', 'team+2 media+1'],
      ['Her maç bir kırılma noktası olabilir ama bunu sezon sonunda konuşuruz.', 'Sakin', 'board+2'],
      ['Doğru, onlara karşı iyi sonuçlar alamadık. Bu yüzden bu hafta işimiz daha ciddi.', 'Dürüst', 'board+1 team-1 media+2']] }] },

  kadroDurumu: { w: 18, qs: [
    { q: ['Kadroda eksik var mı? Yarın sahaya nasıl bir on bir çıkacak?',
      'Rotasyon yapmayı düşünüyor musunuz, yoksa kazanan kadroya dokunmayacak mısınız?',
      'Kondisyon sorunu yaşayan oyuncularınız var mı?',
      'Yarın sahada sürpriz bir isim görecek miyiz?',
      'Yoğun fikstürde oyuncularınız yorgun görünüyor. Nasıl bir plan yaptınız?',
      'Kaptanlık bandı yarın kimde olacak?',
      'Yeni transferler takıma ne kadar uyum sağladı? Yarın oynayacaklar mı?',
      'Son maçta oyundan alınan oyuncuların durumu nasıl?',
      'Kadroda bir kalecilik tartışması var mı?'],
    a: [['On biri antrenmandaki son çalışmadan sonra belirleyeceğiz. Herkes hazır olmalı.', 'Profesyonel', 'team+2 board+1'],
      ['Kazanan takım bozulmaz derler ama yorgunluk da gerçek. Bir iki değişiklik olabilir.', 'Dengeli', 'board+1 team+1'],
      ['Kadroyu rakibe vermem. Yarın on bir belli olduğunda görürsünüz.', 'Kaçamak', 'media-2 team+1'],
      ['Birkaç genç oyuncu kendini gösteriyor. Fırsat verdiğimizde karşılık alacağımızı düşünüyorum.', 'Gençlere güvenen', 'team+1 fans+2 board-1'],
      ['Tıbbi ekip son kararı verecek. Riskli bir oyuncuyu sahaya sürmeyeceğim.', 'Temkinli', 'board+2 harmony+1 fans-1']] },
    { q: ['Sakatlıktan dönen oyuncular yarın forma giyebilecek mi?',
      'Kulübede kimlerin olacağı merak ediliyor. Yedeklerinizin kalitesinden memnun musunuz?',
      'Takımın genel fiziksel durumu nasıl?'],
    a: [['Döndüler ama maç temposu başka. Kademeli olarak süre vereceğiz.', 'Planlı', 'board+2 team+1'],
      ['Kulübemiz güçlü. İkinci yarıda maçı değiştirecek oyuncularımız var.', 'Güvenli', 'team+3'],
      ['Fiziksel olarak iyiyiz. Kafa olarak da iyi olursak sonuç gelecek.', 'Pozitif', 'team+2 media+1'],
      ['Eksiklerimiz var ama bunu bahane etmeyeceğiz.', 'Sorumluluk alan', 'board+2 fans+1']] }] },

  hedefSorusu: { w: 14, qs: [
    { q: ['Sezonun bu noktasında hedefiniz değişti mi?',
      'Taraftar sizden ne bekliyor, siz kendinizden ne bekliyorsunuz?',
      'Ligde {sira}. sıradasınız. Bu sıralama takımın gerçek yeri mi?',
      'Yönetimin hedefi ile sizin hedefiniz aynı mı?',
      'Bu kadroyla sezon sonunda nerede olmayı hayal ediyorsunuz?',
      'Sezon başında konuştuğumuz hedeften şu an daha mı yakınsınız, daha mı uzak?',
      'Önümüzdeki beş maç için kendinize bir puan hedefi koydunuz mu?'],
    a: [['Hedefimiz değişmedi. Her maçı kazanmak için çıkıyoruz; sıralama bunun sonucu.', 'Net', 'board+2 team+1'],
      ['Daha yukarıda olmayı hak ediyoruz. Bunu sahada göstermemiz lazım.', 'İddialı', 'fans+3 team+1 board-1 risk+1'],
      ['Yönetimle aynı masadayız, aynı hedefe bakıyoruz.', 'Uyumlu', 'board+3'],
      ['Hedef konuşmak yerine maç konuşmak istiyorum. Yarınki maç bizim tek hedefimiz.', 'Odaklı', 'team+2 media-1']] }] },

  deplasmanZorlugu: { if: 'away', w: 16, qs: [
    { q: ['Deplasmanda {rakip:ın} taraftarı çok baskılı. Gençleriniz bu atmosferde ne yapar?',
      'Bu sezon deplasman performansınız evinizdeki kadar iyi değil. Sebebi ne?',
      'Yarın zorlu bir deplasman var. Takımın oyun planı değişecek mi?'],
    a: [['Baskı futbolun tuzu biberi. Bu atmosferde oynamak için futbolcu oldular.', 'Cesur', 'team+3 fans+1'],
      ['Deplasmanda daha kontrollü oynayacağız; sabırlı olan kazanacak.', 'Taktik', 'board+2 team+1'],
      ['Rakamlar ortada, deplasmanda daha iyi olmalıyız. Bunu oyuncularla konuştuk.', 'Dürüst', 'board+1 media+2 team-1'],
      ['Saha neresi olursa olsun, çizgiler aynı, top aynı.', 'Özgüvenli', 'team+2 rival+1']] }] },

  evSahibi: { if: 'home', w: 14, qs: [
    { q: ['Yarın tribünler dolu olacak. Taraftarınızdan ne bekliyorsunuz?',
      'Evinizde çok güçlüsünüz. Bu serinin sırrı ne?',
      'Biletler tükendi. Bu baskı oyunculara yük olur mu?'],
    a: [['Taraftarımız ilk düdükten son düdüğe kadar yanımızda olsun. Gerisini biz halledeceğiz.', 'Coşkulu', 'fans+4 team+1'],
      ['Kendi sahamızda rakibe nefes aldırmamak bizim kimliğimiz.', 'İddialı', 'team+2 fans+2 rival+1'],
      ['Baskı değil, destek bu. Oyunculara bunu hep söylüyorum.', 'Pozitif', 'team+2 media+1'],
      ['Ev sahibi olmak avantaj ama tek başına maç kazandırmaz.', 'Temkinli', 'board+2']] }] },
  // a player has complained (or is visibly unhappy) about his minutes
  sureSikayet: { if: 'ptUnhappy', w: 70, qs: [
    { q: ['{oyuncu} son haftalarda yedek kulübesinde. Kendisinin bu durumdan memnun olmadığı konuşuluyor. Ne diyeceksiniz?',
      '{oyuncu:ın} çevresinden "Daha fazla süre istiyor" sesleri geliyor. Kapınız ona açık mı?',
      'Kulübede oturan {oyuncu} sosyal medyada imalı paylaşımlar yaptı. Aranızda bir sorun mu var?'],
    a: [['{oyuncu} bu takımın önemli bir parçası. Formayı antrenmanda kazanacak; kazandığında da bırakmayacak.', 'Adil', 'team+2 harmony+1 pl+1'],
      ['Odam herkese açık. {oyuncu} ile bu hafta oturup konuştuk; ne beklediğimi de ne beklediğini de biliyoruz.', 'Sakin', 'pl+4 media+1 board+1; ?pSensitive: pl+2'],
      ['Kimse burada süre garantisiyle oynamıyor. Bu armayı taşımak isteyen, sahada isteyecek.', 'Sert', 'team+1 board+2 pl-5 harmony-1; ?pAmbitious: pl+2; ?pSensitive: pl-3'],
      ['Önümüzdeki haftalarda {oyuncu:ı} sahada daha çok göreceksiniz. Bu bir söz değil, planın parçası.', 'Destekleyen', 'pl+6 harmony-2 team-1; ?pLoyal: pl+2'],
      ['Sosyal medyayı ben yönetmiyorum. Soyunma odasındaki konular soyunma odasında kalır.', 'Kaçamak', 'media-2 board+1 harmony+1 pl-1']] },
    { q: ['Rotasyonda {oyuncu} hep geride kalıyor. Gelecek sezon planlarınızda yer alıyor mu?',
      'Kadroda süre alamayan oyuncular için devre arasında kiralık seçeneği masada mı? {oyuncu} bunlardan biri mi?'],
    a: [['Planlarımın içinde. Ama planlar performansla değişir; bu herkes için geçerli.', 'Dengeli', 'pl+1 team+1 board+1'],
      ['Gelişimi için oynaması gerekiyorsa kiralık seçeneğini konuşuruz. Oyuncunun kariyeri benim için önemli.', 'Açık sözlü', 'pl+2 board+2 harmony-1; ?pYoung: pl+3; ?pVet: pl-3'],
      ['{oyuncu} kimseye verilmez. Sezonun ikinci yarısında bu takıma çok lazım olacak.', 'Sahiplenen', 'pl+5 fans+1 board-1'],
      ['Bunu basına değil oyuncunun kendisine söylerim. İlk o duymalı.', 'Saygılı', 'pl+3 media-1 harmony+1']] }] },

  // a losing run that is still going (≥3 defeats in a row)
  seriMaglubiyet: { if: 'loseStreak', w: 85, qs: [
    { q: ['Üst üste {seri} yenilgi. Bu kötü gidişi durduracak formül ne?',
      '{seri} maçtır kazanamıyorsunuz ve taraftar sabırsız. Yarın kaybederseniz istifayı düşünür müsünüz?',
      'Takım kendine güvenini kaybetmiş görünüyor. Soyunma odasında neler konuşuldu?'],
    a: [['Formül yok. Basit şeyleri doğru yapacağız: ikili mücadele, koşu, disiplin. Kazanmak oradan gelir.', 'Gerçekçi', 'board+2 team+2 media+1'],
      ['Sorumluluk benim. Oyuncularımın arkasındayım; eleştiri gerekiyorsa bana yapılsın.', 'Koruyucu', 'team+5 harmony+2 board-2 fans+1'],
      ['İstifa kaçmaktır. Ben kaçmam. Bu takımı bu çukurdan çıkaracak olan da biziz.', 'İnatçı', 'fans+3 team+2 board-1 media+1 risk+1; ?boardCritical: board-2'],
      ['Herkes aynaya bakmalı. Bazı oyuncular bu formayı taşımanın ağırlığını unuttu.', 'Suçlayan', 'board+2 fans+2 team-5 harmony-4'],
      ['Kötü giden bir dönem. Önceki sezonlarda da yaşadık, yine çıkacağız. Panik yok.', 'Sakin', 'team+2 board+1 fans-1']] }] },

  // the week after a heavy defeat
  agirYenilgiSonrasi: { if: 'lastBigLoss', w: 75, qs: [
    { q: ['Geçen haftaki {sonSkor} hezimetin izleri silindi mi? Takımın morali nasıl?',
      'Geçen hafta yediğiniz {sonSkor} hâlâ konuşuluyor. Bu hafta neyi değiştirdiniz?',
      'Taraftar hâlâ geçen haftanın şokunda. Onlara bir mesajınız var mı?'],
    a: [['Analizini yaptık, hatalarımızı tek tek gördük. Ama o maçı bir kenara koyduk; bu hafta yeni bir maç.', 'Profesyonel', 'team+3 board+2'],
      ['Taraftarımızdan özür diledik, bir kez daha diliyorum. Telafisi sahada olacak.', 'Mahcup', 'fans+4 media+2 team-1'],
      ['Tek maçla bu takımı yargılayanlar, iyi giderken de tek maçla parlatıyordu. İkisine de itibar etmiyorum.', 'Savunmacı', 'team+3 media-3 fans-1'],
      ['Bu hafta antrenmanlarda farklı bir yüz gördüm. Cevabı sahada vereceğiz.', 'Kararlı', 'team+2 fans+2 risk+1']] }] },

  // the week after a big win
  buyukGalibiyetSonrasi: { if: 'lastBigWin', w: 45, qs: [
    { q: ['Geçen haftaki {sonSkor} galibiyet takıma rehavet getirir mi?',
      '{sonSkor} sonrası herkes {kulup:ı} övüyor. Bu övgüler sizi korkutuyor mu?'],
    a: [['Futbolda en tehlikeli şey, iyi oynadığını düşünmektir. Oyunculara bunu hatırlattım.', 'Temkinli', 'team+2 board+2'],
      ['Rehavet mi? Bu takım galibiyete aç. Geçen hafta aldığımız tadı tekrar istiyoruz.', 'İddialı', 'team+3 fans+3 risk+1'],
      ['Övgüleri de eleştirileri de dışarıda bırakıyoruz. Bu hafta yeni bir sınav.', 'Dengeli', 'team+1 media+1 board+1'],
      ['Bir maç kazandık, kimse kupayı vermedi. Ayaklarımız yere basacak.', 'Mütevazı', 'board+3 fans-1 media+1']] }] },

  // after a late winner last week
  sonDakikaSonrasi: { if: 'lastLateWin', w: 40, qs: [
    { q: ['Geçen hafta galibiyeti son dakikada aldınız. Bu takım sonuna kadar inanıyor mu, yoksa şans mı?',
      'Son dakika golleri bu takımın karakteri mi oldu? Yoksa maçları erken bitirememek bir sorun mu?'],
    a: [['Şans dediğiniz şey doksan dakika koşunca geliyor. Bu takım son düdüğe kadar oynuyor.', 'Gururlu', 'team+3 fans+2'],
      ['Haklısınız, maçları daha erken koparmalıyız. Kalbimiz her hafta buna dayanmaz.', 'Esprili', 'media+2 board+1 team-1'],
      ['Karakter bu. Ama karakteri gösterebilmek için önce oyunu kurmamız gerekiyor; onun üzerinde çalışıyoruz.', 'Analitik', 'board+2 team+1 media+1']] }] },

  // board ultimatum or open pressure from the president
  baskanBaskisi: { if: 'boardCritical', w: 95, qs: [
    { q: ['Başkanın son açıklamalarından sonra koltuğunuz sallanıyor. Bu maç sizin için final mi?',
      'Yönetimin size iki maç süre verdiği konuşuluyor. Doğru mu?',
      'Başkanla aranızda güven kaldı mı?'],
    a: [['Her maç benim için finaldir. Başkanımızla aramızda bir sorun yok; sonuçların sorumluluğunu alıyorum.', 'Sorumluluk alan', 'board+4 team+1 media+1'],
      ['Süre verilip verilmediğini bana sormayın, yönetime sorun. Ben işimi yapıyorum.', 'Mesafeli', 'board-3 media-1 fans+1'],
      ['Bu kulübün başarısı benim koltuğumdan önemli. Ama bu takımı bu noktadan ben çıkaracağım.', 'Kararlı', 'fans+3 team+2 board+1 risk+1'],
      ['Bu kadroyla mucize beklenemez. Bunu yönetime de söyledim, size de söylüyorum.', 'Suçlayan', 'board-6 fans+2 team-2 media+2']] }] },
};

const POST = {

  // ---- generic post-match pools by result (low weight; large phrasing pools so a season does not repeat)
  macAnaliziG: { if: 'win', w: 20, qs: [
    { q: ['Kazandınız ama ilk yarıda zorlandınız. Devre arasında ne söylediniz?',
      'Bu galibiyetin anahtarı neydi sizce?',
      'Galibiyete rağmen eksik gördüğünüz bir şey var mı?',
      'Oyuncu değişiklikleri maçın gidişatını değiştirdi. Planlı mıydı?',
      '{rakip} karşısında beklediğiniz oyunu buldunuz mu?',
      'Üç puan geldi. Bugün takımınızın en çok neyini beğendiniz?'],
    a: [['Devre arasında sakin olmalarını istedim. Oyunun bize geleceğini biliyordum.', 'Sakin', 'team+2 board+1'],
      ['Anahtar mücadeleydi. Bugün her topa giren bir takım vardı.', 'Gururlu', 'team+3 fans+1'],
      ['Eksikler var, her zaman olacak. Kazanırken de hataları konuşacağız.', 'Talepkâr', 'board+2 team-1'],
      ['Değişiklikler planın parçasıydı. Kulübeden gelen arkadaşlar işini yaptı.', 'Taktik', 'team+2 harmony+1'],
      ['Bu takım böyle günlerde de kazanabildiğini gösterdi. Bu daha değerli.', 'Pozitif', 'team+2 media+1']] },
    { q: ['Bu galibiyet sizi hedefe ne kadar yaklaştırdı?', 'Puan tablosuna baktınız mı? {sira}. sıradasınız.', 'Bu sonuçla birlikte taraftarın beklentisi yükselecek. Hazır mısınız?'],
    a: [['Tabloya sezon sonunda bakarız. Bugün sadece bu maçın keyfini çıkarıyoruz.', 'Mütevazı', 'board+2 team+1'],
      ['Beklenti büyük olsun, biz de büyük takımız.', 'İddialı', 'fans+3 team+2 risk+1 board-1'],
      ['Önümüzde çok maç var. Bir galibiyetle şampiyon, bir yenilgiyle düşmüş olmuyoruz.', 'Gerçekçi', 'board+3'],
      ['Taraftarımızın beklentisi bizim motivasyonumuz.', 'Taraftar dostu', 'fans+3 team+1']] }] },
  macAnaliziB: { if: 'draw', w: 20, qs: [
    { q: ['Bir puan. Memnun musunuz, hayal kırıklığı mı?',
      'Beraberliği kazanılmış bir puan olarak mı, kaybedilmiş iki puan olarak mı görüyorsunuz?',
      'Son bölümde kazanmak için daha fazla risk alabilir miydiniz?',
      '{rakip} karşısında pozisyonlar vardı ama gol gelmedi. Bitiricilik sorunu mu var?',
      'Maçın kırılma anı sizce neydi?'],
    a: [['Ne memnunum ne üzgünüm. Puanı alıp bir sonraki maça bakıyoruz.', 'Dengeli', 'board+1 team+1'],
      ['İki puan kaybettik. Bu maç kazanılması gereken bir maçtı.', 'Talepkâr', 'board+2 fans+1 team-2'],
      ['Risk aldık; dengeyi bozsaydık bir puanı da kaybedebilirdik.', 'Temkinli', 'board+2 fans-1'],
      ['Pozisyon üretiyoruz, goller gelecek. Oyuncularıma güvenim tam.', 'Koruyucu', 'team+3 media-1'],
      ['Bugün iki takım da birbirini iyi okudu. Futbol bazen böyle.', 'Sakin', 'media+1']] },
    { q: ['Öne geçtiğiniz maçta skoru koruyamadınız. Konsantrasyon mu, kondisyon mu?',
      'Beraberlik golünü yedikten sonra takım tepki veremedi gibi göründü. Katılıyor musunuz?',
      'Bu sezon berabere biten maç sayınız artıyor. Galibiyete dönüştürmek için ne eksik?',
      'Bu skor puan tablosunda sizi nasıl etkiler?',
      'Bugünkü oyunla kazanmayı hak ettiğinizi düşünüyor musunuz?'],
    a: [['Son bölümde dikkatimiz dağıldı. Bu, çalışarak düzelecek bir şey.', 'Analitik', 'board+2 team+1'],
      ['Takım tepki verdi, sadece son vuruşlarda şanssızdık.', 'Koruyucu', 'team+2 fans-1'],
      ['Beraberlikler galibiyete dönmezse bu yarışta geride kalırız. Bunu herkes bilmeli.', 'Talepkâr', 'board+2 fans+1 team-2'],
      ['Puan tablosunu her hafta konuşursak boğuluruz. Bir sonraki maça bakıyoruz.', 'Sakin', 'team+1 media+1']] }] },
  haftaninMaci: { w: 9, qs: [
    { q: ['Bugünkü maçı tek kelimeyle özetleyin desem?',
      'Maçın oyuncusu sizce kimdi?',
      'Bu maçtan çıkardığınız en önemli ders ne oldu?',
      'Hakem yönetimini nasıl buldunuz?',
      'İkinci yarıdaki değişikliklerinizin mantığını anlatır mısınız?',
      'Oyunun temposu beklediğiniz gibi miydi?',
      'Bugün sahada istediğiniz takımı kaç dakika gördünüz?',
      'Yarın sabah ilk iş olarak neyi düzelteceksiniz?'],
    a: [['Tek kelime mi? "Emek." Bugün herkes çok çalıştı.', 'Takım ruhu', 'team+2; ?loss: team-1 fans-1'],
      ['Tek bir isim vermek istemiyorum, bugün takım olarak oynadık.', 'Birleştiren', 'harmony+2 media-1'],
      ['Hakem hakkında konuşmayacağım. Kendi hatalarımız yeterince fazla.', 'Profesyonel', 'board+2 media+1'],
      ['Değişiklikler oyuna enerji katmak içindi. Kısmen başardık.', 'Analitik', 'board+1 team+1'],
      ['Daha fazlasını görmek istiyorum. Bu takımın sınırları bugün gösterdiğinden çok daha yukarıda.', 'Talepkâr', 'board+2 team-1 fans+1']] }] },
  macAnaliziM: { if: 'loss', w: 20, qs: [
    { q: ['Bu yenilginin sebebi neydi?',
      'Maçın hangi anında kontrolü kaybettiniz?',
      'Oyuncu tercihlerinizde bir hata gördünüz mü?',
      'Yenilgiden sonra soyunma odasında ne konuştunuz?',
      '{rakip} sizden daha mı istekliydi?',
      'Bu sonuç sezon hedeflerinizi etkiler mi?'],
    a: [['Sorumluluk bende. Hazırlıktan oyun planına kadar her şeyi gözden geçireceğim.', 'Sorumluluk alan', 'board+2 team+2 fans+1'],
      ['Bugün kazanmayı hak etmedik. Bunu söylemek zorundayım.', 'Dürüst', 'board+2 fans+1 team-2'],
      ['Detaylara takıldık. Bir duran top, bir dikkatsizlik... maç oradan döndü.', 'Analitik', 'board+1 team+1 media+1'],
      ['Soyunma odasında konuşulanlar orada kalır. Ama kimse mutlu değil, bunu söyleyebilirim.', 'Kapalı', 'harmony+1 media-1'],
      ['Bazı oyuncular bugün kendi seviyesinin çok altındaydı.', 'Suçlayan', 'board+1 fans+1 team-4 harmony-3']] },
    { q: ['Taraftarlar maç sonunda tepki gösterdi. Ne söylemek istersiniz?', 'Yenilgi sonrası takımın morali nasıl?', 'Bir sonraki maça kadar neyi düzeltmeniz gerekiyor?'],
    a: [['Tepkilerinde haklılar. Bu formayı taşıyan herkes onlara cevap vermek zorunda.', 'Kabullenen', 'fans+4 team-1'],
      ['Moral bozuk ama dağılmış bir takım yok. Toparlanacağız.', 'Birleştiren', 'team+3 harmony+1'],
      ['Savunma arkasına atılan toplarda çok açık verdik. Bunu düzelteceğiz.', 'Analitik', 'board+2 media+1'],
      ['Bu yenilgiyi yarın sabaha kadar düşüneceğiz, sonra bırakacağız.', 'Sakin', 'team+2 board+1']] }] },
  golcuSorusu: { if: 'golcu', w: 22, qs: [
    { q: ['{golcu} bugün yine sahnedeydi. Onun için ne söylersiniz?',
      '{golcu:ın} golleri takımın en büyük silahı mı oldu?',
      '{golcu} bu performansla milli takım kapısını çalıyor. Siz ne düşünüyorsunuz?',
      'Golü atan {golcu} maçtan sonra size sarıldı. Aranızdaki ilişki nasıl?',
      '{golcu} bugün fark yarattı. Ondan daha fazlasını bekliyor musunuz?',
      '{golcu:ın} golünden sonra takımın oyunu değişti. Bu bir lider etkisi mi?',
      '{golcu} için transfer söylentileri var. Bu performans fiyatı yükseltir mi?',
      '{golcu} gol sevincinde size doğru koştu. Ne konuştunuz?'],
    a: [['Gol atan da asisti yapan da savunmada top kazanan da aynı derecede değerli. Ama {golcu:ı} ayrıca kutluyorum.', 'Takım ruhu', 'team+2 harmony+1'],
      ['{golcu} her gün antrenmanda bunu hak ediyor. Bugün de karşılığını aldı.', 'Destekleyen', 'team+2 media+1'],
      ['Milli takım kararını federasyon verir. Ama {golcu} bu formda her takımda oynar.', 'Gururlu', 'media+2 fans+2'],
      ['Sevinmesin demiyorum ama yarın sabah yine sıfırdan başlıyoruz.', 'Talepkâr', 'board+2 team-1']] }] },
  siradakiMac: { if: 'sonrakiRakip', w: 12, qs: [
    { q: ['Sırada {sonrakiRakip} var. Bu maçtan nasıl bir enerjiyle çıkıyorsunuz?', 'Hafta içinde {sonrakiRakip} maçı var. Rotasyon olacak mı?', '{sonrakiRakip} maçını şimdiden düşünüyor musunuz?'],
    a: [['Önce dinlenme, sonra {sonrakiRakip}. Sırayı bozmayacağız.', 'Planlı', 'board+2 team+1'],
      ['Bu sonuçtan sonra kimse durmamızı beklemesin.', 'İddialı', 'team+2 fans+2 rival+1'],
      ['Yorgun oyuncuları korumak zorundayız. Değişiklikler olacak.', 'Temkinli', 'board+2 team+1 fans-1'],
      ['Bugünün tadını çıkaralım, yarın {sonrakiRakip:ı} konuşuruz.', 'Esprili', 'media+2']] }] },
  taraftarSorusu: { if: 'home', w: 10, qs: [
    { q: ['Tribünlerden gelen destek oyunu etkiledi mi?', 'Bugün statta {seyirci} taraftar vardı. Onlara ne söylemek istersiniz?', 'Taraftarın maç sonundaki tepkisini nasıl yorumluyorsunuz?'],
    a: [['Bu taraftar bu takımın en büyük gücü. Teşekkür ederim.', 'Taraftar dostu', 'fans+4; ?loss: fans-1'],
      ['Destekleri bizim için çok değerli; daha iyisini hak ediyorlar.', 'Mahcup', 'fans+3 team-1; ?win: fans+1'],
      ['Tribün de saha da aynı amaç için. Birlikte kazanıp birlikte kaybediyoruz.', 'Birleştiren', 'fans+2 team+1 harmony+1']] }] },
  sureSikayetPost: { if: 'ptUnhappy', w: 55, qs: [
    { q: ['{oyuncu} yine oyuna girmedi. Maç sonu yüzünden memnun olmadığı belliydi. Bir açıklamanız olacak mı?',
      'Kulübede kalan {oyuncu} maç sonunda soyunma odasına ilk giden oldu. Aranızda sorun mu var?'],
    a: [['Bugün oyunun ihtiyacı farklıydı. {oyuncu} bu takım için önemli, sırası gelecek.', 'Destekleyen', 'pl+3 team+1'],
      ['Herkes sahada olmak ister, ben de bunu isterim. Ama karar benim ve takım için verdim.', 'Net', 'board+2 pl-3 harmony+1'],
      ['Soyunma odasındaki tavırları ben değerlendiririm. Bu konuyu basınla konuşmayacağım.', 'Kapalı', 'media-2 harmony+1 pl-1'],
      ['Haklı bir hırs bu. Önümüzdeki maçta onu sahada göreceksiniz.', 'Sözlü', 'pl+6 team-2 harmony-1']] }] },

  seriSurdu: { if: 'win winStreak', w: 65, qs: [
    { q: ['Üst üste {seri}. galibiyet. Bu seriyi nereye kadar götürürsünüz?',
      'Kazanmak alışkanlık oldu. Bu takımı durduracak bir şey var mı?',
      '{seri} maçtır kaybetmiyorsunuz. Seriyi nasıl koruyacaksınız?'],
    a: [['Seri falan saymıyoruz. Bir sonraki maç, sadece o.', 'Mütevazı', 'board+2 team+1'],
      ['Bu takım bu formda Avrupa\'da da herkesi zorlar. Durmayacağız.', 'İddialı', 'fans+4 team+2 rival+1 risk+1 board-1'],
      ['Seriler bir gün biter. Önemli olan bittiği gün nasıl tepki vereceğimiz.', 'Temkinli', 'board+2 media+1'],
      ['Bu galibiyetler soyunma odasının, sahadaki on bir kişinin ve kulübede bekleyenlerin. Hepsine teşekkür ediyorum.', 'Takım ruhu', 'team+3 harmony+2']] }] },

  kotuSeriSurdu: { if: 'loss loseStreak', w: 90, qs: [
    { q: ['Bir yenilgi daha. Seri {seri} maça çıktı. Bu takım dağılıyor mu?',
      'Tribünlerden istifa sesleri yükseldi. Duydunuz mu?',
      'Bu gidişle {kulup} hedeflerinden çok uzaklaşıyor. Plan B nedir?'],
    a: [['Duyduk. Taraftar haklı. Bu tabloyu düzeltmek için gece gündüz çalışacağız.', 'Kabullenen', 'fans+3 board+1 team-1'],
      ['Takım dağılmıyor; sonuç alamıyor. Bu ikisi farklı şeyler. Oyunda iyi işaretler var.', 'Savunmacı', 'team+3 fans-2 media-1'],
      ['Kimse kimseyi kurtaramaz; bunu birlikte aşacağız. Benim kapım herkese açık.', 'Birleştiren', 'team+2 harmony+3 board+1'],
      ['Bugün sahada bazı oyuncular yoktu. İsim vermeyeceğim ama kendileri biliyor.', 'Suçlayan', 'board+1 fans+2 team-5 harmony-4 risk+1']] }] },

  sakatlikKriziPost: { if: 'injuryCrisis !win', w: 55, qs: [
    { q: ['Revirde {sakatSayi} oyuncu var ve bugün sonuç alamadınız. Eksiklerin bedelini mi ödüyorsunuz?',
      'Bu kadar eksikle başka bir takım da bu sonucu alırdı. Mazeret mi, gerçek mi?'],
    a: [['Eksikler gerçek ama mazeret değil. Sahadaki on bir kişi kazanmak için yeterliydi.', 'Sorumluluk alan', 'board+2 team-1 media+1'],
      ['Gençlerimiz bugün sınavı geçti. Sonuç gelmedi ama ben gururluyum.', 'Destekleyen', 'team+3 fans+1 board-1'],
      ['Bu tempoda oynayan her takım sakatlık yaşar. Fikstürün de bunda payı var.', 'Savunmacı', 'fans+1 board-2 media-1'],
      ['Sakatlar dönünce bu takımı tanıyamayacaksınız. Biraz sabır istiyorum.', 'Umut veren', 'fans+2 team+1 board+1']] }] },

  baskiAltindaGalibiyet: { if: 'win boardLow', w: 70, qs: [
    { q: ['Çok ihtiyacınız olan bir galibiyet. Bu sonuç koltuğunuzu kurtardı mı?',
      'Haftalardır baskı altındaydınız. Bu galibiyeti kime armağan ediyorsunuz?'],
    a: [['Koltuk değil, kulübün puanı önemliydi. Bu galibiyet oyuncularımın.', 'Alçakgönüllü', 'team+3 board+2'],
      ['Bize inanmayanlar bu akşam ne düşünüyor, merak ediyorum.', 'İğneleyici', 'fans+3 team+1 board-3 media-1 risk+1'],
      ['Tek galibiyet hiçbir şeyi çözmez. Önümüzde çok iş var.', 'Gerçekçi', 'board+3 media+1'],
      ['Zor günlerde yanımızda olan taraftarımıza armağan ediyorum.', 'Duygusal', 'fans+5 board+1']] }] },

  soylentiPost: { if: 'rumour', w: 40, qs: [
    { q: ['Maçtan önce {talipKulup:ın} {oyuncu} için teklif yaptığı yazıldı. Bugünkü performansı bir veda mı?',
      '{oyuncu} bu akşam sahada mıydı, yoksa aklı {talipKulup:da} mıydı?'],
    a: [['{oyuncu:ın} aklı burada. Bugün sahada bunu herkes gördü.', 'Koruyan', 'pl+4 fans+2 board-1'],
      ['Teklif gelirse kulüp değerlendirir. Ben bugünkü maçı konuşmak istiyorum.', 'Kaçamak', 'board+2 media-1 pl-1'],
      ['Böyle haberler oyuncuyu da takımı da yoruyor. Kimin çıkardığını iyi biliyoruz.', 'Sinirli', 'fans+2 media-3 pl+2 risk+1']] }] },
};

/** Job-market news (vacancies, shortlists, rumours linking managers to jobs). Variables: kulup, hoca, eskiKulup, baskan. */
const JOBS = {
  vacancy: { h: ['{kulup} teknik direktörünü arıyor', '{kulup:da} kulübe boş', '{kulup:da} hoca arayışı başladı', 'Yönetim adaylarla görüşüyor'],
    b: ['{kulup} yönetimi, yeni teknik direktör için temaslara başladı. Kulübün kısa sürede karar vermesi bekleniyor.',
      'Takımı geçici olarak yardımcı antrenör çalıştırırken {kulup} yönetiminin birkaç adayla görüştüğü öğrenildi.',
      '{kulup}, yeni teknik direktörde tecrübe ve takımı tanıyan bir isim arıyor.'] },
  shortlist: { h: ['{kulup:ın} listesinde üç isim', '{kulup:da} kısa liste belli oldu', 'Hoca adayları netleşiyor'],
    b: ['Kulis bilgilerine göre {kulup:ın} kısa listesinde {adaylar} yer alıyor.', '{kulup} yönetiminin {adaylar} ile ön görüşme yaptığı iddia edildi.'] },
  linkedUser: { h: ['{kulup:dan} {hoca:a} kanca', '{hoca} {kulup:ın} gündeminde', '{kulup:da} gözler {hoca:da}', 'Sürpriz iddia: {hoca} {kulup:a} mı?'],
    b: ['{kulup} yönetiminin, {eskiKulup} teknik direktörü {hoca:ı} listesine aldığı öğrenildi.',
      'Kulüpten bir yetkili, {hoca:ın} adının yönetim toplantısında geçtiğini doğruladı ancak resmi bir temas olmadığını söyledi.',
      'Son haftalardaki çıkışıyla dikkat çeken {hoca}, {kulup:ın} teknik direktör adayları arasında gösteriliyor.'] },
  linkedUserFree: { h: ['{hoca} yeniden sahalara mı dönüyor?', '{kulup} boşta olan {hoca} ile görüştü', '{hoca:a} sürpriz teklif iddiası'],
    b: ['Bir süredir görev yapmayan {hoca:ın}, {kulup} yönetimiyle bir araya geldiği iddia edildi.',
      '{hoca:ın} menajerinin {kulup} ile ön görüşme yaptığı konuşuluyor.'] },
  linkedAI: { h: ['{kulup:da} {hoca} sesleri', '{hoca} {kulup:ın} masasında', 'Hoca piyasası hareketli'],
    b: ['{kulup:ın}, {eskiKulup:da} görev yapan {hoca} ile ilgilendiği öğrenildi.', 'Kulis bilgilerine göre {hoca}, {kulup:ın} ilk tercihi.'] },
  frontrunner: { h: ['{kulup:da} favori {hoca}', '{hoca} bir adım önde', 'Anlaşma an meselesi mi?'],
    b: ['{kulup} yönetiminin, adaylar arasında {hoca} isminde karar kıldığı ve görüşmelerin son aşamaya geldiği belirtiliyor.'] },
  stays: { h: ['{hoca} kalıyor', '{kulup:dan} {hoca:a} güvenoyu', 'Söylentilere nokta'],
    b: ['{kulup} yönetimi, {hoca} ile yola devam edeceğini açıkladı ve ayrılık iddialarını yalanladı.'] },
};

/**
 * Extra supporter voices ("Tribünden"). Script.data.fans already has result/transfer/manager pools; these add the
 * angry side (boos, resignation calls, board protests), the patient minority, runs, away days, a quiet window,
 * a sold favourite and staff hires. Variables: kisa, etiket, rakip, skor, hoca, hocaSoyad, hocaSoyadEtiket, seri,
 * pos, oyuncu, golcu, baskan, yeniOyuncu, ucret, personel, gorev.
 */
const FANS = {
  win: ['Üç puan geldi, gerisi teferruat. {etiket}', 'Bu galibiyet moral olur. Haftaya daha iyisini istiyoruz.', 'İlk yarı uyuduk, ikinci yarı uyandık. Neyse ki uyandık.',
    '{rakip:ı} geçtik, tabloda yukarı bakıyoruz. Hadi {kisa}!', 'Kazanınca her şey güzel. Kaybedince de buradayız ama kazanmak başka.', 'Sonunda rahat bir maç izledim. Teşekkürler çocuklar.',
    'Orta saha bugün oyunu bıraktırmadı. Bu takım böyle oynasın.', 'Bu puanlar sezon sonunda çok kıymetli olacak, yazın bir kenara.', 'Galibiyet güzel ama kaçan pozisyonlar da kalp krizi.',
    'Bugünkü oyunla gurur duydum. Formayı terlettiler.'],
  draw: ['Bir puan bir puandır ama bu maç kazanılırdı.', 'Ne iyi ne kötü. Tam bir {kisa} maçı.', 'Beraberliğe sevinen mi var, üzülen mi, ben de bilmiyorum.',
    'Son dakikalarda bir gol bulamadık, gene bulamadık.', 'Oyun var ama bitiricilik yok. Forvete ihtiyacımız var.', 'Bu beraberlik ileride can yakar mı, göreceğiz.',
    '{rakip} karşısında {skor}. Haftaya kazanmak zorundayız.', 'Hakem, rüzgâr, zemin... Bahane çok, puan bir.', 'Kötü oynayıp kaybetmemek de bir şeydir. Sanırım.'],
  loss: ['Bu yenilgiyi hak ettik. Oyun yoktu, istek yoktu.', 'Haftaya toparlanmak zorundayız, bu böyle gitmez.', '{rakip} bizden daha çok istedi, o kadar.',
    'İkinci yarıda takım dağıldı. Kondisyon mu, moral mi, bilmiyorum.', 'Yenildik. Şimdi susup çalışma zamanı.', 'Bu kadar pozisyon kaçırırsan kaybedersin, futbol bu.',
    'Hakemi suçlamayacağım, kendi hatalarımızla kaybettik.', 'Savunma bugün yoktu. Her atak gol gibi geldi.', 'Akşam yemeği zehir oldu. Teşekkürler {kisa}.'],
  preMatch: ['Bugün kazanmamız lazım, başka yolu yok. {etiket}', 'Kadroda sürpriz var mı acaba? Hocam beni şaşırt.', 'Maça saatler var, ben şimdiden heyecanlıyım.',
    'Bu maç sezonun kırılma noktası olabilir. Hadi çocuklar!', '{rakip} deplasmanı her zaman zordur ama biz {kisa} taraftarıyız.', 'Kombineyi aldım, atkıyı taktım, gerisi takımda.',
    'Bugün de sahada 11 aslan istiyoruz. {etiket}', 'Maç önü tahminim: 2-1, gol {oyuncu:dan}.', 'Hava soğuk, tribün sıcak olacak. Hadi {kisa}!'],
  bigWin: ['Fark attık! Bu takım güzel oynayınca durdurulamıyor. {etiket}', '{skor}! Bugün herkes on numaraydı.', 'Gol yağmuru! Bunu sık sık görmek istiyoruz.',
    'Bu skoru telefonumun ekranına koyuyorum.', 'Bugün tribünde sesim kısıldı, değdi.'],
  boo: ['Son düdükle birlikte tribünler ıslıkladı. Hak edilmiş bir tepki.', 'Devre arasında soyunma odasına giderken yuhalandılar. Ben de yuhaladım.',
    '{skor} sonrası stattan çıkarken tek bir ses vardı: Yönetim istifa!', 'Maç bitmeden yarım stat boşaldı. Bu tablo her şeyi anlatıyor.',
    'Oyuncular tribüne selam vermeye geldi, tribün sırtını döndü. Yazık.',
    'Bu kadar ıslık bu statta uzun zamandır duyulmamıştı. Sebebi belli.', 'Kaptan tribüne gelince bile ıslık kesilmedi. Mesaj net.',
    'Devre arası ıslık, maç sonu ıslık. Arada ne oldu? Hiçbir şey.', 'Tribünler "Yürü be {kisa}" yerine ıslık çaldı. Bu takım bunu hak etti.',
    'Statta tek ses vardı, o da yuhalama. Yönetim duydu mu acaba?', 'Kale arkasından atılan pankart: "Bu forma ağır". Altına imza atarım.',
    'Islıkladım, utanmıyorum. Bu oyunu alkışlayacak değilim.', 'Ev sahibiyiz ama misafir gibiydik. Islık yerinde.', 'Bu formayı terletmeyen herkesi ıslıklamaya devam edeceğiz.',
    '{hocaSoyad} oyuncu değişikliği yaptığında bütün tribün ıslıkladı. Bir mesaj varsa o da buydu.', 'Kale arkası "Formayı hak edin" diye bağırdı. Duydunuz mu?'],
  protest: ['#{hocaSoyadEtiket}Out etiketi gündemde birinci. Gerisini yönetim düşünsün.', '{hocaSoyad} hocam, istifa da bir erdemdir.',
    'Statta "{hocaSoyad} istifa" tezahüratı yükseldi. Bu artık geri dönmez.', 'Yarın tesislerin önünde toplanıyoruz. Bu gidişe dur demek lazım.',
    '{seri} maçtır kazanamıyoruz. Hâlâ bekleyelim diyen var mı?', 'Hoca gitmeden bu takım düzelmez, kimse kendini kandırmasın.',
    'Pankart hazır: "Sabrımızın sonu". Cumartesi tribündeyiz.',
    'Bu gidişin sorumlusu belli. Ya değişim ya daha kötüsü.', '{hocaSoyad} hoca iyi insan ama bu iş olmuyor. Yollar ayrılmalı.',
    'Sosyal medyada tek gündem var: Değişim. Yönetim bunu görmezden gelemez.', 'Kulüp binasının önünde toplanma çağrısı yapıldı. Ben de oradayım.',
    'Bu kadar kötü oyuna sessiz kalırsak bir dahakine daha kötüsünü izleriz.', 'Tribünden ilk kez bu kadar net bir istifa çağrısı duydum.', 'Bu oyunla küme hattından uzaklaşamayız. Karar zamanı geldi.'],
  boardOut: ['Hoca bir yana, bu yönetim de istifa etmeli. Kulübü bu hale onlar getirdi.', '{baskan} bey, tribünden sesimizi duyuyor musunuz?',
    'Transfer yok, plan yok, oyun yok. Yönetim istifa!', 'Kulüp bu yönetimden büyük. Olağanüstü kongre istiyoruz.',
    'Her yaz aynı vaatler, her kış aynı hayal kırıklığı. Yeter artık yönetim!', 'Bu kadroyu kuranlar da hesap vermeli, sadece hoca değil.'],
  patience: ['Herkes sakin olsun. Hoca değiştirmekle bir yere varamayız, sezon uzun.', 'Islıklamak kolay. Zor günde takımın arkasında durmak taraftarlıktır.',
    'Biz bu kulübü kazanırken değil, kaybederken de sevdik. Devam {etiket}', 'Kadroda sakat çok, takvim ağır. Biraz zaman tanıyalım.',
    'Kötü bir seri ama ikinci yarı oyuna bakın: Takımda ruh var.', 'Bağıranlar çok ama haklı olmak için bağırmak gerekmiyor. Sabır.',
    'Bir maçla şampiyon olmuyoruz, bir maçla da küme düşmüyoruz. Hadi {kisa}!'],
  winStreak: ['{seri} maç üst üste galibiyet! Bu takımı kimse durduramaz {etiket}', 'Seri devam ediyor. {hocaSoyad} hocam, kusura bakma, ilk haftalarda sana çok yüklendim.',
    'Kazanmak alışkanlıktır, bu takım alıştı. {seri} maçtır kaybetmiyoruz.', 'Rakipler artık bizimle oynamaktan korkuyor. Seri sürsün!',
    'Hafta sonu maçını iple çekiyorum. Uzun zamandır böyle hissetmemiştim.', 'Bu takımın hiçbir oyuncusunu değişmem şu an. Hepsi aslan gibi.',
    '{seri}. galibiyet. Sakin olun diyorlar, olamıyorum!'],
  loseStreak: ['{seri} maç üst üste yenilgi. Bu sezon bitti mi?', 'Takım kendine güvenini kaybetmiş. Her golde kafalar düşüyor.',
    '{seri} yenilgi üst üste... Bunun adı kriz.', 'Kötü seriyi kimin bitireceğini merak ediyorum. Oyuncular mı, hoca mı, yönetim mi?',
    'Bu kadar kötü bir seriyi hatırlamıyorum. Babam da hatırlamıyor.', 'Kazanmayı unuttuk. Bir galibiyet ilaç gibi gelir.',
    'Hafta hafta aynı film. Senaryoyu değiştirin artık.'],
  awayWin: ['Deplasmanda {rakip:ı} devirdik! Misafir tribünü bugün coştu {etiket}', 'Kilometrelerce yol geldik, değdi. Deplasmanda üç puan altın değerinde.',
    'Deplasmanda bu kadar rahat oynadığımızı hatırlamıyorum. Bravo çocuklar.', 'Ev sahibi taraftar sustu, bizim tribün konuştu. {skor}!',
    'Deplasman galibiyeti şampiyonluk galibiyetidir. Devam {etiket}'],
  quietWindow: ['Transfer döneminin bitmesine az kaldı ve hâlâ tek imza yok. Yönetim uyuyor mu?', 'Rakipler kadro kuruyor, biz izliyoruz. #TransferYap',
    'Bir stoper bile alamadık mı? Sezon uzun, kadro dar.', 'Yönetim "bütçe" diyor, taraftar "kadro" diyor. Kim haklı, sezon sonunda göreceğiz.',
    'Transfer listesi diye bir şey var mı bu kulüpte? Merak ediyorum.'],
  starSold: ['{oyuncu:ı} sattık, yerine kimseyi almadık. Plan bu mu?', '{oyuncu} gitti, formasıyla birlikte takımın yüreği de gitti.',
    '{ucret:a} {oyuncu} satılır mı? Satılmaz! Ama satıldı işte.', 'Bir yıldızımızı daha uğurladık. Her yaz vitrin gibi kulüp.',
    '{oyuncu:ın} attığı golleri kim atacak şimdi? Cevap verin.', 'Para kasaya girdi, kupalar rafa girmedi.'],
  staffHire: ['Teknik ekibe {personel} geldi. Küçük ama doğru bir hamle.', 'Yeni {gorev} {personel}. Kulüpte bir şeyler kıpırdıyor.',
    'Teknik ekip güçleniyor. {personel:a} hoş geldin diyoruz {etiket}', 'Oyuncu değil ama {personel} transferi de önemli. Arka planda iyi işler oluyor.'],
  topScorer: ['{golcu} bugün yine konuştu. Bu çocuk başka bir seviye.', '{golcu:ı} kim durduracak? Hiç kimse!', 'Golü attı, tribüne koştu, hepimizi ağlattı. {golcu} {etiket}',
    '{golcu:ın} sözleşmesini hemen uzatın, şaka yapmıyorum.'],
  cleanSheet: ['Kalemizi gole kapattık. Savunma bugün kusursuzdu.', 'Gol yemeden kazanmak ayrı bir keyif. Arka dörtlü aslan gibi.',
    'Rakip kaleyi bir kere bile ciddi zorlamadı. Disiplin dediğin budur.'],
};

let done = false;
/** Register the extra lines into Script.data once (idempotent; safe to call from every entry point). */
export function registerLines() {
  if (done) return; const Sc = S(); if (!Sc || !Sc.data) return;
  const D = Sc.data;
  for (const k in PRE) if (!D.press.pre[k]) D.press.pre[k] = PRE[k];
  for (const k in POST) if (!D.press.post[k]) D.press.post[k] = POST[k];
  D.news.jobs = Object.assign({}, JOBS, D.news.jobs || {});
  for (const k in FANS) D.fans[k] = (D.fans[k] || []).concat(FANS[k].filter((x) => !(D.fans[k] || []).includes(x)));
  for (const k in PRE3) if (!D.press.pre[k]) D.press.pre[k] = PRE3[k];
  for (const k in POST3) if (!D.press.post[k]) D.press.post[k] = POST3[k];
  for (const k in FANS3) D.fans[k] = (D.fans[k] || []).concat(FANS3[k].filter((x) => !(D.fans[k] || []).includes(x)));
  done = true;
}
registerLines();
export const EXTRA_COUNTS = () => ({ pre: Object.keys(PRE).length, post: Object.keys(POST).length, jobNews: Object.keys(JOBS).length, fanLines: Object.values(FANS).reduce((n, a) => n + a.length, 0) });
