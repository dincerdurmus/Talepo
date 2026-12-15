import type { Metadata } from "next";
import Link from "next/link";
import { Contact, LegalShell, Section } from "@/components/legal/LegalDocument";
import { LEGAL_ENTITY } from "@/lib/legal/company-info";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Kullanım koşulları",
  description: "Talepo’da talep, teklif, mesajlaşma, üyelik, abonelik ve başvuru kuralları.",
};

export default function KullanimKosullariPage() {
  return (
    <LegalShell
      title="Kullanım koşulları"
      intro={<p>Talepo’da ihtiyacınızı yazabilir, gelen teklifleri karşılaştırabilir veya bir talebe teklif verebilirsiniz. Bu koşullar, hesabınızı kullanırken hem sizin hem Talepo’nun sorumluluklarını açıklar.</p>}
      shortcuts={[["teklif", "Talep ve teklif"], ["planlar", "Ücretler"], ["iptal", "İptal ve cayma"], ["sikayet", "Sorun bildirimi"], ["iletisim", "İletişim"]]}
    >
      <Section id="iletisim" title="Talepo’yu kim işletiyor?">
        <Contact />
        <p>Talepo alıcıyla satıcıyı buluşturur. Satıcıdan aldığınız ürünün veya hizmetin bedelini Talepo tahsil etmez. Talepo’nun kendi ücretli üyelik hizmeti ayrı bir işlemdir.</p>
      </Section>
      <Section id="uyelik" title="Hesabınız ve firma yetkileri">
        <p>Talepo’yu kullanmak için 18 yaşını doldurmuş olmanız gerekir. Kendi bilgilerinizi kullanın ve iletişim bilgilerinizi güncel tutun. Hesabınızı veya giriş kodlarınızı başkalarıyla paylaşmayın.</p>
        <p>Firma adına yalnızca yetkili olduğunuz işlemleri yapın. Birden fazla firmada görevliyseniz teklif göndermeden önce seçili hesabı kontrol edin. Ekip üyelerinin erişimi rollerine göre değişir. Firma planını ve ödemelerini yalnızca firma sahibi yönetebilir.</p>
        <p>Hesabınıza izinsiz girildiğini düşünüyorsanız şifrenizi değiştirin. Güvenlik bildirimi veya hesap kapatma talebiniz için <a href="#iletisim">işletmeciye</a> başvurabilirsiniz. Ücretli planın yenilenmesini durdurmak hesabınızı kapatmaz.</p>
      </Section>
      <Section id="teklif" title="Talep, teklif ve anlaşma">
        <p><strong>Talep oluştururken</strong> miktarı, teknik özellikleri, teslim yerini ve varsa bütçeyi kontrol edin. Maira metninizi düzenleyebilir ve kategori önerebilir. Hatalı bir öneriyi düzeltin. Fiyat tahminleri ve eşleştirmeler teklif veya sonuç garantisi vermez.</p>
        <p><strong>Teklif verirken</strong> toplam fiyatı, vergi ve nakliye durumunu, teslim süresini, geçerlilik tarihini ve kapsam dışında kalan işleri açıkça belirtin. Karşı teklif, ilk tekliften farklı koşullar içerebilir.</p>
        <p><strong>Fiyat karşılaştırması.</strong> Birim fiyat verdiğinizde miktarı ve ölçü birimini girin. Talepo, bildirilen miktar, KDV ve nakliye bilgileriyle tutarı hesaplar. Belirtilmemiş masrafları ve kısmi tekliflerin kapsamını satıcıyla netleştirin.</p>
        <p><strong>Gizli Envanter.</strong> Firma otomatik teklife izin verdiğinde süre, talebin yayımlanması ve güncel teklif koşullarının kaydedilmesi arasından daha geç olan tarihte başlar. 24 saat dolduğunda stok, yetki ve eşleşme koşulları hâlâ uygunsa teklif ilk otomatik kontrolde alıcıya ücretsiz iletilir. Firma ilgili talebe teklif vermeyeceğini bildirirse otomatik teklif gönderilmez.</p>
        <p><strong>Tekrar alım.</strong> Önceki bir talebi kullanarak taslak oluşturabilirsiniz. Güncel miktarı, fiyat beklentinizi ve teslim koşullarını kontrol edip yayımlayana kadar talep firmalara açılmaz.</p>
        <p><strong>Kabul etmeden önce</strong> son fiyat ve koşulları inceleyin. Uygun tekliflerde sınırlı yazılı soru ve yanıt özelliği bulunur. Kabul ettiğiniz teklif için taraflar arasında mesajlaşma açılır. Kabulün hukuki sonuçları teklifin içeriği ve tarafların beyanlarına göre belirlenir.</p>
        <p>Ürünün veya hizmetin teslimi, bedeli, faturası, garanti ve iade koşullarıyla ilgili yükümlülükler alıcı ve satıcı arasındaki işleme göre belirlenir. Talepo emanet ödeme hizmeti sunmaz. Talepo’nun kanundan doğan sorumlulukları saklıdır.</p>
      </Section>
      <Section id="planlar" title="Planlar, ücretler ve ödeme">
        <p>Talep oluşturmak ücretsizdir. Bireysel planda aylık teklif sınırı vardır. Profesyonel planın kapsamı ve fiyatı <Link href="/#planlar">Planlar</Link> bölümünde yer alır. Uygun firma hesaplarında Gizli Envanter ayrı bir ücretli eklentidir.</p>
        <p>Ödeme seçeneği kapalıyken gösterilen ücretler bilgi amaçlıdır. Planı görüntülemek veya talep yazmak ödeme başlatmaz. Satın alıma açık olmayan ek paketler için ücret alınmaz.</p>
        <p>Satın alma sunulduğunda onay vermeden önce toplam ücreti, vergileri, dönemi ve varsa yenileme koşullarını kontrol edin. {LEGAL_ENTITY.vatIncluded && <>{LEGAL_ENTITY.vatIncluded} </>}Ödemeniz doğrulandığında ilgili haklar hesabınıza tanımlanır. Tek seferlik paketler kendiliğinden yenilenmez.</p>
      </Section>
      <Section id="iptal" title="Yenilemeyi durdurma, fesih ve cayma">
        <p><strong>Yenilemeyi durdurmak için</strong> <Link href="/panel/plan">Plan ve teklif hakları</Link> ekranında etkin aboneliğinizin iptal seçeneğini kullanın. İşlem onaylandığında normal akışta dönem sonuna kadar erişiminiz sürer ve sonraki dönem için tahsilat yapılmaz.</p>
        <p><strong>Fesih veya cayma talebi</strong> yenilemeyi durdurmaktan farklıdır. Ticari veya mesleki amaç dışında hareket eden tüketiciler, mesafeli hizmet sözleşmelerinde kural olarak sözleşmenin kurulduğu tarihten itibaren 14 gün içinde gerekçe göstermeden cayabilir. Kanuni istisnalar ancak ilgili işlemde koşulları oluşmuşsa uygulanır.</p>
        <p>Talebinizi ilgili işlem, tarih ve hesap bilgileriyle birlikte <a href="#iletisim">işletmeciye</a> yazılı olarak veya mevzuata uygun kalıcı bir veri saklayıcısıyla iletebilirsiniz. Bildirimin bir kopyasını saklayın. Şifrenizi veya kart bilgilerinizi göndermeyin.</p>
        <p>Yasal fesih süreleri, kullanılmayan süreye ilişkin bedel iadeleri ve ayıplı hizmetten kaynaklanan haklarınız saklıdır. Yenilemeyi durdurma işlemi bu haklardan vazgeçtiğiniz anlamına gelmez.</p>
      </Section>
      <Section id="icerik" title="İçerik ve kullanım kuralları">
        <p>Metin ve görselleriniz üzerinde gerekli haklara sahip olmalısınız. Talepo’ya bunları hizmeti sunmak için gereken ölçüde saklama, çoğaltma, biçimlendirme ve ilgili taraflara gösterme konusunda sınırlı ve bedelsiz izin verirsiniz. İçeriğin hakları size aittir veya ilgili hak sahibinde kalır.</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>Yanıltıcı talepler, sahte değerlendirmeler, toplu veya ilgisiz teklifler göndermeyin.</li>
          <li>İzinsiz kimlik, marka veya firma bilgisi kullanmayın. Tehdit, taciz, ayrımcılık veya üçüncü kişilerin haklarını ihlal eden içerik paylaşmayın.</li>
          <li>Satışı yasak olan ya da gerekli iznine sahip olmadığınız ürün ve hizmetleri sunmayın.</li>
          <li>Teklif, değerlendirme ve kabul öncesi soru alanlarında telefon, e-posta, IBAN veya dış iletişim bağlantısı paylaşmayın. Bu içerikler engellenebilir.</li>
          <li>Platformdan edindiğiniz bilgileri izinsiz pazarlama için kullanmayın. Yetkisiz erişim, otomatik veri toplama ve hizmeti aksatan işlemler yapmayın.</li>
        </ul>
      </Section>
      <Section id="sikayet" title="İnceleme ve sorun bildirimi">
        <p>Kategorisi belirsiz veya inceleme gerektiren talepler onaylanana kadar satıcılara gösterilmez. Yetkili ekip ilk metni inceleyebilir, talebin anlamını koruyarak kategoriyi, başlığı ve açıklamayı düzeltebilir ya da talebi reddedebilir.</p>
        <p>İlgili talep veya teklif ekranında <strong>Sorun bildir</strong> seçeneği varsa konuyu seçin ve sorunu açıklayın. Gereksiz kişisel bilgileri görsellerden çıkarın. Başvuru kodunuzu saklayın ve gelişmeleri <Link href="/panel/bildirimler">Bildirimler</Link> bölümünden takip edin.</p>
        <p>İhlalin ağırlığına göre içerik kaldırılabilir, kullanım geçici olarak kısıtlanabilir veya hesap kapatılabilir. Bir karara itiraz ederken ilgili kayıt numarasını ve gerekçenizi <a href="#iletisim">işletmeciye</a> iletin.</p>
      </Section>
      <Section id="haklar" title="Gizlilik, hizmet ve uyuşmazlıklar">
        <p>Kişisel verilerin işlenmesi ve başvuru yolları <Link href="/gizlilik-politikasi">KVKK Aydınlatma Metni</Link> içinde açıklanır. Bu koşulları kabul etmeniz kişisel verileriniz için açık rıza verdiğiniz anlamına gelmez.</p>
        <p>Bakım veya teknik arızalar hizmeti geçici olarak etkileyebilir. Tarafların kanundan doğan sorumlulukları ve yargı yollarına başvurma hakkı saklıdır.</p>
        <p>Türkiye Cumhuriyeti hukuku uygulanır. Tüketiciler, uyuşmazlığın tutarı ve niteliğine göre tüketici hakem heyetine veya gerekli hâllerde arabuluculuğa başvurduktan sonra tüketici mahkemesine başvurabilir. Diğer uyuşmazlıklarda görevli ve yetkili merciler mevzuata göre belirlenir.</p>
        <p>Koşullar değişirse güncel metin bu sayfada yayımlanır. Esaslı değişiklikler için gereken bildirim ve onay süreçleri ayrıca uygulanır. Değişiklikler kazanılmış haklarınızı ortadan kaldırmaz.</p>
      </Section>
    </LegalShell>
  );
}
