import { FormEvent, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { createExpressRegistration } from '../api/expressRegistrationApi';
import JacketConfigurator from '../components/JacketConfigurator';
import ShirtConfigurator from '../components/ShirtConfigurator';
import SuitConfigurator from '../components/SuitConfigurator';
import PantConfigurator from '../components/PantConfigurator';
import VestConfigurator from '../components/VestConfigurator';
import TuxedoConfigurator from '../components/TuxedoConfigurator';
import { measurementDefinitions } from '../data/measurementDefinitions';
import type { CurrencyType, OrderPaymentStatus } from '../types/order';
import { getCurrencyLabel, getPaymentStatusLabel } from '../types/order';
import type { JacketConfig } from '../types/jacket';
import type { ShirtConfig } from '../types/shirt';
import type { TuxedoConfig } from '../types/tuxedo';
import type { PantConfig } from '../types/pant';
import { DEFAULT_PANT_CONFIG } from '../types/pant';
import type { VestConfig } from '../types/vest';
import { DEFAULT_VEST_CONFIG, vestLapelKey } from '../types/vest';
import type { MeasurementDefinition } from '../types/measurement';
import type { ProductType } from '../types/production';
import { getProductTypeLabel } from '../types/production';
import type { ExpressRegistrationResponse } from '../types/expressRegistration';

type Step = 1 | 2;

type CustomerForm = {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  heightCm: string;
  weightKg: string;
  address: string;
  notes: string;
};

type OrderForm = {
  productType: ProductType;
  orderDate: string;
  expectedDeliveryDate: string;
  totalAmount: string;
  currency: CurrencyType;
  paymentStatus: OrderPaymentStatus;
  notes: string;
};

const steps: Array<{ number: Step; label: string }> = [
  { number: 1, label: 'Müşteri ve Ölçüler' },
  { number: 2, label: 'Konfigürasyon' },
];

const productTypes: ProductType[] = ['SHIRT', 'JACKET', 'TROUSERS', 'VEST', 'SUIT', 'SMOKIN'];
const currencies: CurrencyType[] = ['TRY', 'USD', 'EUR'];
const paymentStatuses: OrderPaymentStatus[] = ['UNPAID', 'PAID'];

const emptyCustomer: CustomerForm = {
  firstName: '',
  lastName: '',
  phone: '',
  email: '',
  heightCm: '',
  weightKg: '',
  address: '',
  notes: '',
};

const emptyOrder: OrderForm = {
  productType: 'SHIRT',
  orderDate: new Date().toISOString().slice(0, 10),
  expectedDeliveryDate: '',
  totalAmount: '',
  currency: 'TRY',
  paymentStatus: 'UNPAID',
  notes: '',
};

const defaultJacketConfig: JacketConfig = {
  styleKey: 'sb-2b-blazer',
  lapelStyle: 'notch',
  lapelWidth: 'standard',
  pocketStyle: 'with_flap',
  fit: 'regular',
  vent: 'single',
  fabricKey: 'karels-navy',
  fabricLabel: 'Karels',
};

const defaultShirtConfig: ShirtConfig = {
  collarStyle: 'new-kent',
  collarButtons: '1',
  cuffStyle: 'single-cuff-1-button',
  fit: 'normal',
  fabricKey: '',
  fabricLabel: '',
};

const defaultTuxedoConfig: TuxedoConfig = {
  style: 'single_breasted_1',
  lapelStyle: 'notch',
  lapelWidth: 'narrow',
  pocketStyle: 'double_welt',
  fabricKey: '2192',
  fabricLabel: 'Karels',
};

function sections(definitions: MeasurementDefinition[]) {
  return [
    { title: 'Üst Beden', from: 1, to: 19, definitions: definitions.filter((item) => item.order <= 19) },
    { title: 'Sağ Bacak', from: 20, to: 25, definitions: definitions.filter((item) => item.order >= 20) },
  ];
}

function addDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function addOneMonth() {
  const date = new Date();
  date.setMonth(date.getMonth() + 1);
  return date.toISOString().slice(0, 10);
}

function optionalNumber(value: string) {
  return value.trim() ? Number(value) : undefined;
}

function optionalText(value: string) {
  const trimmed = value.trim();
  return trimmed || undefined;
}

function formatDate(value: string) {
  return value ? new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium' }).format(new Date(value)) : '-';
}

function formatMoney(value: string, currency: CurrencyType) {
  const amount = Number(value || 0);
  try {
    return new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(Number.isFinite(amount) ? amount : 0);
  } catch {
    return `${Number.isFinite(amount) ? amount : 0} TL`;
  }
}

export function ExpressRegistrationPage() {
  const [step, setStep] = useState<Step>(1);
  const [customer, setCustomer] = useState<CustomerForm>(emptyCustomer);
  const [order, setOrder] = useState<OrderForm>(emptyOrder);
  const [jacketConfig, setJacketConfig] = useState<JacketConfig>(defaultJacketConfig);
  const [shirtConfig, setShirtConfig] = useState<ShirtConfig>(defaultShirtConfig);
  const [tuxedoConfig, setTuxedoConfig] = useState<TuxedoConfig>(defaultTuxedoConfig);
  const [vestConfig, setVestConfig] = useState<VestConfig>(DEFAULT_VEST_CONFIG);
  const [pantConfig, setPantConfig] = useState<PantConfig>(DEFAULT_PANT_CONFIG);
  const [measuredAt, setMeasuredAt] = useState(new Date().toISOString().slice(0, 10));
  const [measurementNotes, setMeasurementNotes] = useState('');
  const [measurementSearch, setMeasurementSearch] = useState('');
  const [measurementValues, setMeasurementValues] = useState<Record<string, string>>({});
  const [previewDefinition, setPreviewDefinition] = useState<MeasurementDefinition | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<ExpressRegistrationResponse | null>(null);

  const enteredCount = useMemo(
    () => measurementDefinitions.filter((definition) => measurementValues[definition.key]?.trim()).length,
    [measurementValues]
  );
  const missingCount = measurementDefinitions.length - enteredCount;
  const filteredDefinitions = useMemo(() => {
    const query = measurementSearch.trim().toLocaleLowerCase('tr-TR');
    if (!query) {
      return measurementDefinitions;
    }
    return measurementDefinitions.filter((definition) => definition.label.toLocaleLowerCase('tr-TR').includes(query));
  }, [measurementSearch]);
  const groupedDefinitions = sections(filteredDefinitions);

  function updateCustomer<K extends keyof CustomerForm>(field: K, value: CustomerForm[K]) {
    setCustomer((current) => ({ ...current, [field]: value }));
    setError(null);
  }

  function updateOrder<K extends keyof OrderForm>(field: K, value: OrderForm[K]) {
    setOrder((current) => ({ ...current, [field]: value }));
    setError(null);
  }

  function updateProductType(nextType: ProductType) {
    setOrder((current) => ({ ...current, productType: nextType }));
    setError(null);
  }

  function validateCustomer() {
    if (!customer.firstName.trim()) {
      return 'Ad alanı zorunludur.';
    }
    if (!customer.lastName.trim()) {
      return 'Soyad alanı zorunludur.';
    }
    if (!customer.phone.trim()) {
      return 'Telefon alanı zorunludur.';
    }
    if (customer.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim())) {
      return 'Geçerli bir e-posta adresi girin.';
    }
    if (customer.heightCm.trim() && Number(customer.heightCm) <= 0) {
      return 'Boy değeri pozitif olmalıdır.';
    }
    if (customer.weightKg.trim() && Number(customer.weightKg) <= 0) {
      return 'Kilo değeri pozitif olmalıdır.';
    }
    return null;
  }

  function validateOrder() {
    if (!order.productType) {
      return 'Ürün tipi seçimi zorunludur.';
    }
    if (!order.currency) {
      return 'Para birimi seçimi zorunludur.';
    }
    if (!order.paymentStatus) {
      return 'Ödeme durumu seçimi zorunludur.';
    }
    if (order.totalAmount.trim() && Number(order.totalAmount) < 0) {
      return 'Fiyat pozitif olmalıdır.';
    }
    return null;
  }

  function goNext() {
    setError(null);
    if (step === 1) {
      const validationError = validateCustomer();
      if (validationError) {
        setError(validationError);
        return;
      }
      if (enteredCount === 0 && !window.confirm('Henüz hiçbir ölçü girmediniz. Yine de devam etmek istiyor musunuz?')) {
        return;
      }
      setStep(2);
      return;
    }
  }

  function goBack() {
    setError(null);
    setStep((current) => Math.max(1, current - 1) as Step);
  }

  function buildMeasurementValues() {
    return measurementDefinitions
      .filter((definition) => measurementValues[definition.key]?.trim())
      .map((definition) => ({
        definitionKey: definition.key,
        definitionOrder: definition.order,
        definitionLabel: definition.label,
        numericValue: Number(measurementValues[definition.key]),
        unit: definition.unit,
      }));
  }

  function buildOrderPayload() {
    const payload = {
      productType: order.productType,
      orderDate: optionalText(order.orderDate),
      expectedDeliveryDate: optionalText(order.expectedDeliveryDate),
      totalAmount: optionalNumber(order.totalAmount),
      currency: order.currency,
      paymentStatus: order.paymentStatus,
      notes: optionalText(order.notes),
    };

    if (order.productType === 'JACKET' || order.productType === 'SUIT') {
      Object.assign(payload, {
        jacketStyleKey: jacketConfig.styleKey,
        jacketLapelStyle: jacketConfig.lapelStyle,
        jacketLapelWidth: jacketConfig.lapelWidth,
        jacketPocketStyle: jacketConfig.pocketStyle,
        jacketFabricKey: jacketConfig.fabricKey,
        jacketFabricLabel: jacketConfig.fabricLabel,
        jacketFit: jacketConfig.fit,
        jacketVent: jacketConfig.vent,
      });
    }

    if (order.productType === 'SHIRT') {
      Object.assign(payload, {
        shirtCollarStyle: shirtConfig.collarStyle,
        shirtCollarButtons: shirtConfig.collarButtons,
        shirtCuffStyle: shirtConfig.cuffStyle,
        shirtFabricKey: shirtConfig.fabricKey,
        shirtFabricLabel: shirtConfig.fabricLabel,
        shirtFit: shirtConfig.fit,
      });
    }

    if (order.productType === 'SMOKIN') {
      Object.assign(payload, {
        tuxedoStyle: tuxedoConfig.style,
        tuxedoLapelStyle: tuxedoConfig.lapelStyle,
        tuxedoLapelWidth: tuxedoConfig.lapelWidth,
        tuxedoPocketStyle: tuxedoConfig.pocketStyle,
        tuxedoFabricKey: tuxedoConfig.fabricKey,
        tuxedoFabricLabel: tuxedoConfig.fabricLabel,
      });
    }

    if (order.productType === 'VEST') {
      Object.assign(payload, {
        vestLapelStyle: vestLapelKey(vestConfig),
        vestFabricKey: vestConfig.fabricKey,
        vestFabricLabel: vestConfig.fabricLabel,
      });
    }

    if (order.productType === 'TROUSERS' || order.productType === 'SUIT') {
      Object.assign(payload, {
        pantFasteningStyle: pantConfig.fasteningStyle,
        pantPleatStyle: pantConfig.pleatStyle,
        pantFabricKey: pantConfig.fabricKey,
        pantFabricLabel: pantConfig.fabricLabel,
        pantFit: pantConfig.fit,
        pantLegStyle: pantConfig.legStyle,
        pantDrape: pantConfig.drape,
      });
    }

    return payload;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const customerError = validateCustomer();
    const orderError = validateOrder();
    if (customerError || orderError) {
      setError(customerError ?? orderError);
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const response = await createExpressRegistration({
        customer: {
          firstName: customer.firstName.trim(),
          lastName: customer.lastName.trim(),
          phone: customer.phone.trim(),
          email: optionalText(customer.email),
          heightCm: optionalNumber(customer.heightCm),
          weightKg: optionalNumber(customer.weightKg),
          address: optionalText(customer.address),
          notes: optionalText(customer.notes),
        },
        measurement: {
          measuredAt: optionalText(measuredAt),
          notes: optionalText(measurementNotes),
          values: buildMeasurementValues(),
        },
        order: buildOrderPayload(),
      });
      setResult(response);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Ekspres kayıt tamamlanırken bir sorun oluştu.');
    } finally {
      setIsSubmitting(false);
    }
  }

  function resetWizard() {
    setStep(1);
    setCustomer(emptyCustomer);
    setOrder(emptyOrder);
    setJacketConfig(defaultJacketConfig);
    setShirtConfig(defaultShirtConfig);
    setTuxedoConfig(defaultTuxedoConfig);
    setVestConfig(DEFAULT_VEST_CONFIG);
    setPantConfig(DEFAULT_PANT_CONFIG);
    setMeasuredAt(new Date().toISOString().slice(0, 10));
    setMeasurementNotes('');
    setMeasurementSearch('');
    setMeasurementValues({});
    setResult(null);
    setError(null);
  }

  const configuratorPanel = (
    <div className="express-configurator-shell">
      <div className="express-configurator-controls">
        {order.productType === 'JACKET' && (
          <JacketConfigurator mode="controls-all" value={jacketConfig} onChange={setJacketConfig} />
        )}
        {order.productType === 'SUIT' && (
          <SuitConfigurator
            mode="controls-all"
            value={jacketConfig}
            onChange={setJacketConfig}
            pantValue={pantConfig}
            onPantChange={setPantConfig}
          />
        )}
        {order.productType === 'SHIRT' && (
          <ShirtConfigurator mode="controls-all" value={shirtConfig} onChange={setShirtConfig} />
        )}
        {order.productType === 'SMOKIN' && (
          <TuxedoConfigurator mode="controls-all" value={tuxedoConfig} onChange={setTuxedoConfig} />
        )}
        {order.productType === 'VEST' && (
          <VestConfigurator mode="controls-only" value={vestConfig} onChange={setVestConfig} />
        )}
        {order.productType === 'TROUSERS' && (
          <PantConfigurator mode="controls-only" value={pantConfig} onChange={setPantConfig} />
        )}
      </div>

      <div className="express-configurator-viewer">
        {order.productType === 'JACKET' && (
          <JacketConfigurator mode="viewer-only" value={jacketConfig} onChange={setJacketConfig} />
        )}
        {order.productType === 'SUIT' && (
          <SuitConfigurator
            mode="viewer-only"
            value={jacketConfig}
            onChange={setJacketConfig}
            pantValue={pantConfig}
            onPantChange={setPantConfig}
          />
        )}
        {order.productType === 'SHIRT' && (
          <ShirtConfigurator mode="viewer-only" value={shirtConfig} onChange={setShirtConfig} />
        )}
        {order.productType === 'SMOKIN' && (
          <TuxedoConfigurator mode="viewer-only" value={tuxedoConfig} onChange={setTuxedoConfig} />
        )}
        {order.productType === 'VEST' && (
          <VestConfigurator mode="viewer-only" value={vestConfig} onChange={setVestConfig} />
        )}
        {order.productType === 'TROUSERS' && (
          <PantConfigurator mode="viewer-only" value={pantConfig} onChange={setPantConfig} />
        )}
      </div>
    </div>
  );

  if (result) {
    return (
      <section className="express-page">
        <div className="express-success-panel">
          <span className="eyebrow">Ekspres Kayıt</span>
          <h2>Ekspres kayıt tamamlandı</h2>
          <p>{result.message}</p>
          <div className="express-result-grid">
            <span>Müşteri<strong>{result.customerFullName}</strong></span>
            <span>Sipariş No<strong>{result.orderNumber}</strong></span>
            <span>Üretim İşi<strong>{result.productionJobNumber}</strong></span>
            <span>Güncel Aşama<strong>{result.productionStageName}</strong></span>
          </div>
          <div className="form-actions">
            <Link className="primary-button" to="/admin/workflow">Üretim Takibine Git</Link>
            <Link className="ghost-button" to="/admin/customers">Müşteri Listesine Git</Link>
            <button className="ghost-button" type="button" onClick={resetWizard}>Yeni Ekspres Kayıt</button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="express-page">
      <div className="page-header express-hero">
        <div className="section-heading">
          <span className="eyebrow">Hızlı atölye akışı</span>
          <h2>Ekspres Kayıt</h2>
          <p>Kapıdan ilk kez gelen müşteri için müşteri kaydı, ölçü alma ve sipariş oluşturma adımlarını tek akışta tamamlayın.</p>
        </div>
      </div>

      <div className="express-stepper">
        {steps.map((item) => (
          <button
            type="button"
            key={item.number}
            className={item.number === step ? 'active' : item.number < step ? 'completed' : ''}
            onClick={() => item.number < step && setStep(item.number)}
          >
            <span>{item.number}</span>
            <strong>{item.label}</strong>
          </button>
        ))}
      </div>

      {error && <div className="state-message error dashboard-state">{error}</div>}

      <form className="express-step-card" onSubmit={handleSubmit}>
        {step === 1 && (
          <div className="express-form-block">
            <div className="section-header">
              <div>
                <span className="eyebrow">1. Adım</span>
                <h2>Müşteri Bilgileri</h2>
              </div>
            </div>
            <div className="form-grid express-customer-form">
              <label className="field"><span>Ad <em>Zorunlu</em></span><input value={customer.firstName} onChange={(event) => updateCustomer('firstName', event.target.value)} /></label>
              <label className="field"><span>Soyad <em>Zorunlu</em></span><input value={customer.lastName} onChange={(event) => updateCustomer('lastName', event.target.value)} /></label>
              <label className="field"><span>Telefon <em>Zorunlu</em></span><input value={customer.phone} onChange={(event) => updateCustomer('phone', event.target.value)} /></label>
              <label className="field"><span>E-posta</span><input type="email" value={customer.email} onChange={(event) => updateCustomer('email', event.target.value)} /></label>
              <label className="field"><span>Boy (cm)</span><input type="number" min="0" step="0.1" value={customer.heightCm} onChange={(event) => updateCustomer('heightCm', event.target.value)} /></label>
              <label className="field"><span>Kilo (kg)</span><input type="number" min="0" step="0.1" value={customer.weightKg} onChange={(event) => updateCustomer('weightKg', event.target.value)} /></label>
              <label className="field wide"><span>Adres</span><textarea rows={3} value={customer.address} onChange={(event) => updateCustomer('address', event.target.value)} /></label>
              <label className="field wide"><span>Notlar</span><textarea rows={3} value={customer.notes} onChange={(event) => updateCustomer('notes', event.target.value)} /></label>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="express-form-block">
            <div className="section-header">
              <div>
                <span className="eyebrow">1. Adım</span>
                <h2>Ölçü Alma</h2>
              </div>
              <div className="measurement-progress">
                <strong>Girilen Ölçü: {enteredCount} / {measurementDefinitions.length}</strong>
                <span>Eksik Ölçü: {missingCount}</span>
              </div>
            </div>
            <div className="measurement-toolbar">
              <label className="field"><span>Ölçüm Tarihi</span><input type="date" value={measuredAt} onChange={(event) => setMeasuredAt(event.target.value)} /></label>
              <label className="field"><span>Ölçü Ara</span><input value={measurementSearch} onChange={(event) => setMeasurementSearch(event.target.value)} placeholder="Ölçü adı yazın" /></label>
            </div>
            <label className="field">
              <span>Genel Ölçü Notu</span>
              <textarea rows={3} value={measurementNotes} onChange={(event) => setMeasurementNotes(event.target.value)} />
            </label>

            {groupedDefinitions.map((section) => (
              <section className="measurement-section" key={section.title}>
                <div className="section-header">
                  <div>
                    <span className="eyebrow">{section.from}-{section.to}</span>
                    <h2>{section.title}</h2>
                  </div>
                </div>
                <div className="measurement-card-grid">
                  {section.definitions.map((definition) => (
                    <article className="measurement-card" key={definition.key}>
                      <div className="measurement-card-header">
                        <span>{definition.order}</span>
                        <strong>{definition.label}</strong>
                      </div>
                      <button className="measurement-image-button" type="button" onClick={() => setPreviewDefinition(definition)}>
                        {definition.imageSrc ? <img src={definition.imageSrc} alt={definition.label} /> : <span>Görsel yok</span>}
                      </button>
                      <div className="measurement-card-body">
                        <label>
                          <span>Ölçü Değeri</span>
                          <div className="measurement-value-field">
                            <input
                              type="number"
                              min="0"
                              step="0.1"
                              inputMode="decimal"
                              placeholder="Örn. 42.5"
                              value={measurementValues[definition.key] ?? ''}
                              onChange={(event) => setMeasurementValues((current) => ({ ...current, [definition.key]: event.target.value }))}
                            />
                            <em>{definition.unit}</em>
                          </div>
                        </label>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        {step === 2 && (
          <div className="express-form-block">
            <div className="section-header">
              <div>
                <span className="eyebrow">2. Adım</span>
                <h2>Sipariş ve Konfigürasyon</h2>
              </div>
            </div>
            <div className="form-grid express-order-form">
              <label className="field"><span>Ürün Tipi <em>Zorunlu</em></span><select value={order.productType} onChange={(event) => updateProductType(event.target.value as ProductType)}>{productTypes.map((type) => <option value={type} key={type}>{getProductTypeLabel(type)}</option>)}</select></label>
              <label className="field"><span>Sipariş Tarihi</span><input type="date" value={order.orderDate} onChange={(event) => updateOrder('orderDate', event.target.value)} /></label>
              <label className="field"><span>Teslim Tarihi</span><input type="date" value={order.expectedDeliveryDate} onChange={(event) => updateOrder('expectedDeliveryDate', event.target.value)} /><div className="quick-date-actions"><button type="button" onClick={() => updateOrder('expectedDeliveryDate', addDays(10))}>10 Gün</button><button type="button" onClick={() => updateOrder('expectedDeliveryDate', addDays(15))}>15 Gün</button><button type="button" onClick={() => updateOrder('expectedDeliveryDate', addOneMonth())}>1 Ay</button></div></label>
              <label className="field"><span>Fiyat</span><input type="number" min="0" step="0.01" value={order.totalAmount} onChange={(event) => updateOrder('totalAmount', event.target.value)} /></label>
              <label className="field"><span>Para Birimi <em>Zorunlu</em></span><select value={order.currency} onChange={(event) => updateOrder('currency', event.target.value as CurrencyType)}>{currencies.map((currency) => <option value={currency} key={currency}>{getCurrencyLabel(currency)}</option>)}</select></label>
              <label className="field"><span>Ödeme Durumu <em>Zorunlu</em></span><select value={order.paymentStatus} onChange={(event) => updateOrder('paymentStatus', event.target.value as OrderPaymentStatus)}>{paymentStatuses.map((status) => <option value={status} key={status}>{getPaymentStatusLabel(status)}</option>)}</select></label>
              <label className="field wide"><span>Sipariş Notu</span><textarea rows={3} value={order.notes} onChange={(event) => updateOrder('notes', event.target.value)} /></label>
            </div>
            {configuratorPanel}
          </div>
        )}

        {step === 2 && (
          <div className="express-form-block">
            <div className="section-header">
              <div>
                <span className="eyebrow">Kontrol</span>
                <h2>Kayıt Özeti</h2>
              </div>
            </div>
            <div className="express-summary-grid">
              <article>
                <span className="eyebrow">Müşteri</span>
                <h3>{customer.firstName} {customer.lastName}</h3>
                <p>{customer.phone}</p>
                <p>{customer.heightCm || '-'} cm / {customer.weightKg || '-'} kg</p>
              </article>
              <article>
                <span className="eyebrow">Ölçü</span>
                <h3>{formatDate(measuredAt)}</h3>
                <p>Girilen Ölçü: {enteredCount}</p>
                <p>Eksik Ölçü: {missingCount}</p>
                <p>{measurementNotes || '-'}</p>
              </article>
              <article>
                <span className="eyebrow">Sipariş</span>
                <h3>{getProductTypeLabel(order.productType)}</h3>
                <p>Teslim: {formatDate(order.expectedDeliveryDate)}</p>
                <p>{formatMoney(order.totalAmount, order.currency)}</p>
                <p>{getPaymentStatusLabel(order.paymentStatus)}</p>
                <p>{order.notes || '-'}</p>
              </article>
            </div>
          </div>
        )}

        <div className="form-actions express-actions">
          {step > 1 && <button className="ghost-button" type="button" onClick={goBack}>Geri</button>}
          {step < 2 && <button className="primary-button" type="button" onClick={goNext}>Konfigürasyona Geç</button>}
          {step === 2 && <button className="primary-button" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Tamamlanıyor...' : 'Ekspres Kaydı Tamamla'}</button>}
        </div>
      </form>

      {previewDefinition && (
        <button className="measurement-preview" type="button" onClick={() => setPreviewDefinition(null)}>
          <span className="measurement-preview-panel">
            <strong>{previewDefinition.order}. {previewDefinition.label}</strong>
            {previewDefinition.imageSrc && <img src={previewDefinition.imageSrc} alt={previewDefinition.label} />}
          </span>
        </button>
      )}
    </section>
  );
}
