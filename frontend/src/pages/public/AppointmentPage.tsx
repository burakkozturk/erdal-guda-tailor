import { FormEvent } from 'react';
import appointmentImg from '../../assets/imgs/erdalguda-15.jpg';
import { products } from '../../data/products';

export function AppointmentPage() {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    window.alert("Randevu modülü sonraki aşamada backend'e bağlanacaktır.");
  }

  return (
    <div className="public-page">
      <section className="public-page-hero appointment-hero">
        <span className="kicker">Randevu</span>
        <h1>Özel atölye randevusu talep edin.</h1>
        <p>
          İhtiyacınızı ve tercih ettiğiniz tarihi paylaşın. Randevu modülü sonraki aşamada doğrudan
          atölye operasyon paneline bağlanacaktır.
        </p>
      </section>

      <section className="appointment-layout">
        <form className="appointment-form public-form" onSubmit={handleSubmit}>
          <label>
            <span>Ad Soyad</span>
            <input placeholder="Adınız ve soyadınız" />
          </label>
          <label>
            <span>Telefon</span>
            <input placeholder="Telefon numarası" />
          </label>
          <label>
            <span>E-posta</span>
            <input type="email" placeholder="E-posta adresi" />
          </label>
          <label>
            <span>Talep Edilen Hizmet</span>
            <select defaultValue="">
              <option value="" disabled>
                Hizmet seçin
              </option>
              {products.map((product) => (
                <option key={product.id}>{product.title}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Tercih Edilen Tarih</span>
            <input type="date" />
          </label>
          <label className="wide">
            <span>Notlar</span>
            <textarea rows={5} placeholder="Kullanım amacı, tercih edilen zaman veya özel notlar" />
          </label>
          <button className="button button-dark" type="submit">
            Talep Gönder
          </button>
        </form>

        <div className="appointment-image-panel">
          <img src={appointmentImg} alt="Erdal Güda atölye" />
          <div className="appointment-image-caption">
            <span className="kicker">Atölye ortamı</span>
            <p>Sakin, odaklı ve kişisel bir ölçü deneyimi için atölyemize bekliyoruz.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
