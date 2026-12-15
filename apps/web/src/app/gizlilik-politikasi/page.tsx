import type { Metadata } from "next";
import Link from "next/link";
import { Contact, LegalShell, Section } from "@/components/legal/LegalDocument";
import { LEGAL_ENTITY } from "@/lib/legal/company-info";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "KVKK Aydınlatma Metni",
  description: "Talepo’da kişisel verilerin hangi amaçlarla kullanıldığı, kimlerle paylaşıldığı ve haklarınız.",
};

export default function KvkkAydinlatmaPage() {
  return (
    <LegalShell privacy
      title="KVKK Aydınlatma Metni"
      intro={<p>Talepo’yu ziyaret ettiğinizde, talep oluşturduğunuzda veya teklif verdiğinizde hangi bilgilerinizin nasıl kullanıldığını burada bulabilirsiniz. Bu metin 6698 sayılı Kanun’un 10. maddesi kapsamında bilgilendirme amaçlıdır. Bu metni okumanız açık rıza verdiğiniz anlamına gelmez.</p>}
      shortcuts={[["veriler", "Veriler ve amaçlar"], ["paylasim", "Kimler görebilir?"], ["cerezler", "Çerezler"], ["haklar", "Haklarınız"], ["basvuru", "Başvuru"]]}
    >
      <Section id="iletisim" title="Veri sorumlusu ve iletişim">
        <Contact privacy />
      </Section>
      <Section id="toplama" title="Bilgilerinizi nasıl alıyoruz?">
        <p>Üyelik ve profil formlarından, talep ve teklif alanlarından, yazışmalardan, yüklediğiniz dosyalardan ve başvurularınızdan elektronik ortamda bilgi alırız. Tarayıcınız, oturum ve işlem kayıtları bazı verileri otomatik olarak sağlar.</p>
        <p>Bir firma sizi ekibine davet ederse iletişim adresiniz firmadan gelir. Seçtiğiniz sosyal giriş hizmeti kimlik doğrulama bilgilerini, ödeme hizmeti kullanıldığında ise ödeme kuruluşu işlem sonucunu iletir.</p>
      </Section>
      <Section id="veriler" title="Hangi bilgileri, hangi amaçla işliyoruz?">
        <p>Aşağıdaki hukuki sebepler 6698 sayılı Kanun’un 5. maddesine dayanır. Sözleşme gerekçesi, yalnızca taraf olduğunuz sözleşmenin kurulması veya uygulanması için doğrudan gerekli bilgilerle sınırlıdır.</p>
        <p><strong>Hesap ve oturum.</strong> Hesabınızı oluşturmak, kimliğinizi doğrulamak ve oturumu sürdürmek için ad, e-posta, varsa telefon, profil resmi, üye numarası, şifre özeti veya sosyal giriş hesabı kimliği ile sağlayıcının verdiği erişim ve yenileme bilgilerini işleriz (m. 5/2-c).</p>
        <p><strong>Firma ve ekip.</strong> Firma profilini ve erişim yetkilerini yönetmek için firma adı, temsilci bilgileri, adres, iletişim, görsel, kategori, ekip rolü ve davet kayıtlarını işleriz. Sözleşmenin tarafı olanlar için m. 5/2-c, diğer temsilci ve üyelerin yetkilerini yönetmek için temel haklarını korumak şartıyla meşru menfaat (m. 5/2-f) esas alınır.</p>
        <p><strong>Talep, teklif ve iletişim.</strong> İlk metin, düzenlenen açıklama, kategori, konum, miktar, bütçe, görsel, fiyat, pazarlık, teslim süresi, mesaj, değerlendirme, kayıtlı arama ve bildirim tercihlerini hizmeti sunmak için kullanırız (m. 5/2-c). Bu bilgiler talebinizi uygun satıcılara göstermeye, teklifleri karşılaştırmaya ve takibinizdeki gelişmeleri iletmeye yarar.</p>
        <p><strong>Tekrar alım ve Maira.</strong> Tamamlanan bir talebin seçtiğiniz özelliklerini yalnızca kaydettiğinizde Maira’nın alım tercihleri listesinde gösteririz. Listeyi kullanarak taslak açabilir, kayıtlı seçimi silebilirsiniz. Hatırlatma ayrı bir tercihtir. Açarsanız talep ve hesap bilgilerinizle seçtiğiniz aralıkta uygulama içi bildirim oluştururuz. Hatırlatmayı kapatabilir, asıl işlem kaydını değiştirmeden seçiminizi kaldırabilirsiniz.</p>
        <p><strong>Firma tercihleri ve geri bildirim.</strong> Hizmet illeri, asgari adet, uzmanlıklar ve duraklatma tercihi eşleştirmede kullanılır. Teklif vermeme gerekçesi seçerseniz firma ve talep bağlantısıyla saklarız. Alıcıya, ortak gerekçelerden hareketle firma adlarını belirtmeden öneriler gösterebiliriz.</p>
        <p><strong>İşlem deneyimi.</strong> İki tarafın tamamlandığını doğruladığı işlerde tekrar alım oranını ve alıcıların teslim zamanı, fiyat ve sorun çözümüyle ilgili isteğe bağlı yanıtlarını son 365 gün için hesaplarız. Her gösterge için en az beş farklı alıcının verisi varsa toplu sonucu gösteririz. Her soruda alıcının açıklanmış son yanıtını kullanırız.</p>
        <p><strong>Talebin firmalara ulaşması.</strong> Eşleşen bir firmanın üyeleri ilanı firma hesabında açtığında, aynı firmayı bir kez saymak için hesap ve eşleşme bilgileriyle işlem zamanını kaydederiz. Bu kayıtlar hangi taleplerin ilgi görmediğini tespit etmek için kullanılır. Yönetim raporunda talebi açan firma sayısı gösterilir. Bu ölçümü temel hak ve özgürlüklerinizi zedelememek kaydıyla hizmeti iyileştirmeye yönelik meşru menfaatimiz kapsamında yaparız (m. 5/2-f).</p>
        <p><strong>Öneri ve eşleştirme.</strong> Seçtiğiniz işlev için gerekli metin, görsel, ürün özellikleri, asistan yanıtları ve firma tercihleriyle özet, kategori, eşleşme puanı veya teklif taslağı oluşturulabilir (m. 5/2-c). Tahminler görünürlük ve sıralamayı etkileyebilir. Yayımlamadan önce önerileri kontrol edebilirsiniz.</p>
        <p><strong>Üyelik, ödeme ve fatura.</strong> Planı, kotayı, işlem tarihini, tutarı ve ödeme sonucunu haklarınızı tanımlamak için işleriz (m. 5/2-c). Fatura düzenlenmesi ve zorunlu kayıtların saklanması için gerekli ad, adres, vergi ve işlem bilgilerini yasal yükümlülüklerimiz kapsamında kullanırız (m. 5/2-ç).</p>
        <p><strong>Güvenlik ve destek.</strong> Oturum, bağlantı, kullanım, hata ve yönetici işlem kayıtları ile ihlal bildirimlerini sahteciliği önleme, içeriği denetleme ve hataları giderme amaçlarıyla, temel haklarınızı zedelememek şartıyla işleriz (m. 5/2-f). Şikâyet, mesaj, karar ve işlem geçmişini bir hakkın korunması için gerektiğinde (m. 5/2-e), yetkili kurumların hukuka uygun taleplerini karşılamak için ise yükümlülüğümüz ölçüsünde kullanırız (m. 5/2-ç).</p>
      </Section>
      <Section id="paylasim" title="Kimler hangi bilgileri görebilir?">
        <p>Yurt içindeki paylaşımlar, Kanun’un 8. maddesi uyarınca yukarıdaki amaç ve hukuki sebeplerle ilgili alıcının ihtiyaç duyduğu bilgilerle sınırlıdır.</p>
        <ul className="list-disc space-y-3 pl-5">
          <li><strong>Alıcılar, satıcılar ve ekip üyeleri</strong> yetkileri kapsamında yayımlanan talepleri, teklifleri, ilgili profilleri, yazışmaları ve değerlendirmeleri görebilir. İnceleme bekleyen talepler satıcılara açılmaz.</li>
          <li><strong>Yetkili Talepo ekibi</strong> şikâyet ve incelemelerde gereken içeriği, ilk talep metnini ve düzeltme geçmişini görevine göre görebilir.</li>
          <li><strong>Altyapı sağlayıcıları</strong> hizmeti çalıştırmak, dosyaları barındırmak ve kayıtları saklamak için gerekli verileri işler. Bildirim hizmeti etkinse e-posta adresi, mesaj ve ilgili işlem bağlantısı teslimat için e-posta sağlayıcısına iletilir.</li>
          <li><strong>Sosyal giriş sağlayıcısı</strong> üzerinden giriş yapmayı seçtiğinizde, örneğin Google ile, hesabı doğrulamak için gerekli bilgiler ilgili sağlayıcıyla paylaşılır.</li>
          <li><strong>Yapay zekâ sağlayıcıları</strong> ilgili hizmet etkinse sınıflandırma, metin önerisi, eşleştirme veya içerik denetimi için gerekli metin, firma açıklaması, ölçüt ya da görseli işleyebilir. Ana sayfadaki ilk özet tarayıcınızda hazırlanır. Sonraki adımlarda etkin özelliklere bağlı olarak örneğin OpenAI hizmetlerinden yararlanılabilir.</li>
          <li><strong>Ödeme kuruluşu</strong> üzerinden ödeme sunulduğunda ad, iletişim, fatura, varsa firma vergi bilgileri, IP adresi ve işlem bilgileri ödeme için iyzico’ya iletilebilir. Kart bilgilerinizi yalnız ödeme kuruluşunun formuna girin.</li>
          <li><strong>Yetkili kamu kurumları ve yargı mercileri</strong> kanuni yükümlülük veya bir hakkın korunması için gerekli bilgileri alabilir.</li>
        </ul>
        {LEGAL_ENTITY.hostingProvider && <p>Barındırma hizmeti · {LEGAL_ENTITY.hostingProvider}</p>}
        {LEGAL_ENTITY.databaseProvider && <p>Veritabanı hizmeti · {LEGAL_ENTITY.databaseProvider}</p>}
        {LEGAL_ENTITY.emailProvider && <p>E-posta hizmeti · {LEGAL_ENTITY.emailProvider}</p>}
        <p><strong>Yurt dışına aktarım.</strong> Verilerin yurt dışında saklanması veya yurt dışından erişilmesi hâlinde Kanun’un 9. maddesindeki koşullar ayrıca aranır. Yeterlilik kararı veya uygun güvence gibi dayanakların ilgili hizmet özelinde belirlenmesi gerekir. {LEGAL_ENTITY.transferNotice ?? "Etkin sağlayıcıların veri merkezleri ve uygulanabilecek aktarım mekanizmalarına ilişkin doğrulama henüz tamamlanmadı."}</p>
        <p>Talep metinlerine, herkese gösterilebilecek görsellere veya asistan alanlarına kimlik belgesi, sağlık bilgisi, banka bilgisi, özel yazışma veya başkalarına ait gereksiz veriler eklemeyin. Otomatik kontroller her bilgiyi tespit edemeyebilir.</p>
      </Section>
      <Section id="cerezler" title="Çerezler ve cihazınızdaki kayıtlar">
        <p><strong>Oturum ve güvenlik.</strong> Oturum açma ve istek güvenliği için gerekli çerezler kullanılır. Oturum çerezi 30 güne kadar geçerli olabilir ve kullanım sırasında yenilenebilir. Firma seçimi 180 güne kadar, yönetici doğrulaması 8 saate kadar hatırlanabilir.</p>
        <p><strong>Taslaklar ve tercihler.</strong> Tarayıcı belleğinde talep taslağı 7 güne, giriş sırasında bekletilen taslak 30 dakikaya kadar geri yüklenebilir. Bazı teklif ve firma taslakları sekme oturumunda tutulur. Özellik önerilerinin tekrarını azaltan tercih kayıtları 7, 30 veya 90 gün etkili olabilir. Bu süreler dolduğunda eski kayıtların cihazdan aynı anda silinmesi garanti edilmez.</p>
        <p>Ana sayfadan devam ettiğinizde talep metni sayfa adresinde ve tarayıcı geçmişinde yer alabilir. Ortak cihazda oturumu kapatın ve gerekiyorsa geçmişi ve site verilerini temizleyin. Çerezleri engellemeniz girişi etkileyebilir. Site verilerini temizlemek taslakları silebilir.</p>
      </Section>
      <Section id="saklama" title="Bilgiler ne kadar saklanır?">
        <p>Saklama süresi verinin amacına göre değişir. Hesap ve işlem kayıtları için hizmetin devamı, faturalarda yasal süreler, şikâyetlerde ise inceleme ve olası uyuşmazlık süreleri dikkate alınır. Hesabın kapanması yasal saklama yükümlülüklerini sona erdirmez.</p>
        <p>İşlemeyi gerektiren bütün sebepler ortadan kalktığında bilgiler Kanun’un 7. maddesi uyarınca silinmeli, yok edilmeli veya anonim hâle getirilmelidir. Bu konuda başvuruda bulunabilirsiniz.</p>
      </Section>
      <Section id="haklar" title="Haklarınız">
        <p>Kanun’un 11. maddesi kapsamında verilerinizin işlenip işlenmediğini öğrenebilir, işlenmişse bilgi isteyebilir, amacını ve bu amaca uygun kullanılıp kullanılmadığını sorabilirsiniz. Türkiye’de ve yurt dışında verilerin aktarıldığı üçüncü kişileri öğrenebilirsiniz.</p>
        <p>Eksik veya yanlış bilgilerin düzeltilmesini, koşulları oluştuğunda silinmesini veya yok edilmesini ve bu işlemlerin verilerin aktarıldığı kişilere bildirilmesini isteyebilirsiniz. Yalnızca otomatik analiz sonucunda aleyhinize bir sonuç doğmasına itiraz edebilir ve kanuna aykırı işleme nedeniyle uğradığınız zararın giderilmesini talep edebilirsiniz.</p>
      </Section>
      <Section id="basvuru" title="Nasıl başvurabilirsiniz?">
        <p>Başvurunuzu <a href="#iletisim">veri sorumlusuna</a> yazılı olarak, KEP, güvenli elektronik imza, mobil imza veya daha önce bildirdiğiniz ve sistemde kayıtlı e-posta adresiniz üzerinden iletebilirsiniz. İlan edilmemiş bir adrese kişisel bilgiler göndermeyin.</p>
        <p>Talebinizi, adınızı ve soyadınızı, tebligat adresinizi, varsa iletişim bilgilerinizi ve mevzuatın gerektirdiği kimlik bilgilerini belirtin. Yazılı başvurunuzu imzalayın ve ilgili belgeleri ekleyin. Talep veya teklif içindeki sorun bildirim alanını kişisel veri başvurusu için kullanmayın.</p>
        <p>Başvurular en kısa sürede ve en geç 30 gün içinde kural olarak ücretsiz sonuçlandırılır. Ek maliyet doğarsa Kurulun belirlediği tarife uygulanabilir. Başvurunun reddi, yetersiz yanıt veya süresinde yanıt verilmemesi durumunda cevabı öğrendiğiniz tarihten itibaren 30 gün ve her durumda başvuru tarihinden itibaren 60 gün içinde Kişisel Verileri Koruma Kuruluna şikâyette bulunabilirsiniz.</p>
        <p><Link href="/kullanim-kosullari">Kullanım koşullarını inceleyin</Link></p>
      </Section>
    </LegalShell>
  );
}
