import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, money, when } from '../api.js';
import { useAuth } from '../App.jsx';
import { CATEGORIES, Field, Msg, useMsg } from '../ui.jsx';
import Profile from './Profile.jsx';

function CropAdvisor() {
  const [soil, setSoil] = useState('');
  const [season, setSeason] = useState('');
  const [results, setResults] = useState(null);
  const [m, setM] = useMsg();
  useEffect(() => {
    const q = new URLSearchParams();
    if (soil) q.set('soil', soil);
    if (season) q.set('season', season);
    setM(''); setResults(null);
    api(`/farmer/crops?${q}`).then(setResults).catch((err) => setM(err.message));
  }, [soil, season]);
  return (
    <div className="crop-recommendations">
      <div className="crop-filters">
        <label className="field"><span>Soil type</span><select value={soil} onChange={(e) => setSoil(e.target.value)}><option value="">All soils</option>{['Alluvial', 'Black', 'Red', 'Laterite', 'Sandy', 'Clay', 'Loamy'].map((x) => <option key={x}>{x}</option>)}</select></label>
        <label className="field"><span>Season</span><select value={season} onChange={(e) => setSeason(e.target.value)}><option value="">All seasons</option>{['Kharif', 'Rabi', 'Zaid', 'Perennial'].map((x) => <option key={x}>{x}</option>)}</select></label>
      </div>
      <Msg m={m} />
      {!results ? <p>Loading recommended crops…</p> : results.length === 0 ? <p className="muted">No crops match these filters yet. Ask your admin to add suitable crops.</p> : <div className="products">
        {results.map((crop) => <article key={crop._id} className="product">{crop.imageUrl && <img className="crop-card-image" src={crop.imageUrl} alt={crop.name} />}<h2>{crop.name}</h2><p><strong>Suitable soil:</strong> {crop.soilTypes.join(', ')}</p><p><strong>Season:</strong> {crop.seasons.join(', ')}</p>{crop.description && <p className="muted">{crop.description}</p>}</article>)}
      </div>}
    </div>
  );
}

function Disease() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [res, setRes] = useState(null);
  const [history, setHistory] = useState([]);
  const [m, setM] = useMsg();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const load = () => api('/farmer/detections').then(setHistory).catch(() => {});
  useEffect(() => { load(); }, []);
  const pick = (e) => {
    const x = e.target.files[0]; setRes(null); setM('');
    setFile(x || null); setPreview(x ? URL.createObjectURL(x) : '');
  };
  const analyze = async () => {
    setBusy(true); setM(''); setRes(null); setProgress('Preparing the photo…');
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const blob = await new Promise((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error('Could not prepare this photo. Try another image.')), 'image/jpeg', 0.82));
      const photo = new File([blob], 'plant-photo.jpg', { type: 'image/jpeg' });
      const form = new FormData(); form.append('image', photo);
      setProgress('Sending the photo to Gemini for analysis…');
      setRes(await api('/farmer/detect-disease', { method: 'POST', form }));
      setProgress('Analysis complete.'); load();
    } catch (err) { setM(err.message); setProgress(''); }
    finally { setBusy(false); }
  };
  return (
    <div className="two">
      <div className="panel">
        <h2>Check a plant for disease</h2>
        <p className="muted">Upload a clear, close photo of one affected leaf or fruit (JPG, PNG or WebP, up to 5 MB). Gemini AI analyses it.</p>
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pick} aria-label="Plant photo" />
        {preview && <img className="preview" src={preview} alt="Selected plant" />}
        <Msg m={m} />
        <button className="btn" disabled={!file || busy} onClick={analyze}>{busy ? 'Analysing…' : 'Analyse plant'}</button>
        {busy && <p className="analysis-progress" role="status"><span className="loading-dot" />{progress}</p>}
      </div>
      <div>
        {res && (
          <div className="panel">
            <h2>{res.healthy ? 'Looks healthy' : res.disease} <small className="muted">{res.plant} · {Math.round(res.confidence)}% confident</small></h2>
            <p>{res.symptoms}</p>
            {res.treatment?.length > 0 && <><h3>What to do</h3><ul>{res.treatment.map((t, i) => <li key={i}>{t}</li>)}</ul></>}
            {res.prevention?.length > 0 && <><h3>How to prevent it</h3><ul>{res.prevention.map((t, i) => <li key={i}>{t}</li>)}</ul></>}
            <p className="muted">AI results can be wrong. For serious outbreaks, confirm with a local agriculture officer.</p>
          </div>
        )}
        <div className="panel">
          <h2>Past checks</h2>
          {history.length === 0 ? <p className="muted">Your analysed plants will appear here.</p> :
            history.map((h) => <p key={h._id} className="row"><span><strong>{h.plant}</strong>: {h.healthy ? 'healthy' : h.disease}</span><span className="muted">{when(h.createdAt)}</span></p>)}
        </div>
      </div>
    </div>
  );
}

const blank = { name: '', category: 'Vegetables', price: '', unit: 'kg', stock: '' };
function Products() {
  const [list, setList] = useState([]);
  const [approval, setApproval] = useState(null);
  const [farmingType, setFarmingType] = useState('');
  const [verificationDoc, setVerificationDoc] = useState(null);
  const [submittingApplication, setSubmittingApplication] = useState(false);
  const [f, setF] = useState(blank);
  const [image, setImage] = useState(null);
  const [currentImage, setCurrentImage] = useState('');
  const [imagePreview, setImagePreview] = useState('');
  const [editing, setEditing] = useState(null);
  const [m, setM] = useMsg();
  const [nameError, setNameError] = useState('');
  const load = () => api('/farmer/products').then(setList).catch((e) => setM(e.message));
  const loadApproval = () => api('/farmer/approval').then((data) => { setApproval(data); setFarmingType(data.farmingType || ''); }).catch((e) => setM(e.message));
  useEffect(() => {
    load(); loadApproval();
    const timer = setInterval(() => api('/farmer/approval').then(setApproval).catch(() => {}), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!image) { setImagePreview(currentImage); return; }
    const url = URL.createObjectURL(image);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image, currentImage]);
  const set = (k) => (e) => {
    setF({ ...f, [k]: e.target.value });
    if (k === 'name') setNameError('');
  };
  const submit = async (e) => {
    e.preventDefault(); setM('');
    const productName = f.name.trim();
    if (!productName) { setNameError('Enter a product name.'); return; }
    if (!/^[\p{L}_ ]+$/u.test(productName)) { setNameError('Use letters, spaces, and underscores only.'); return; }
    setNameError('');
    try {
      const form = new FormData();
      Object.entries(f).forEach(([key, value]) => form.append(key, value));
      if (image) form.append('image', image);
      await api(editing ? `/farmer/products/${editing}` : '/farmer/products', { method: editing ? 'PUT' : 'POST', form });
      setM(editing ? 'Product updated' : 'Product listed for customers', 'ok'); setF(blank); setImage(null); setCurrentImage(''); setEditing(null); setNameError(''); load();
    } catch (err) { setM(err.message); }
  };
  const del = async (p) => {
    if (!window.confirm(`Remove ${p.name} from sale?`)) return;
    try { await api(`/farmer/products/${p._id}`, { method: 'DELETE' }); load(); } catch (err) { setM(err.message); }
  };
  const setAvailability = async (p, available) => {
    setM('');
    try {
      await api(`/farmer/products/${p._id}/availability`, { method: 'PATCH', body: { available } });
      setList((current) => current.map((item) => item._id === p._id ? { ...item, available } : item));
      setM(`${p.name} marked ${available ? 'available' : 'not available'}.`, 'ok');
    } catch (err) { setM(err.message); }
  };
  const submitApplication = async (e) => {
    e.preventDefault(); setM(''); setSubmittingApplication(true);
    try {
      const form = new FormData();
      form.append('farmingType', farmingType);
      form.append('document', verificationDoc);
      const result = await api('/farmer/approval', { method: 'POST', form });
      setApproval({ ...approval, status: result.status, message: result.message, submitted: true });
      setVerificationDoc(null);
      setM('Verification submitted. You can continue using the other farmer tools while the admin reviews it.', 'ok');
    } catch (err) { setM(err.message); }
    finally { setSubmittingApplication(false); }
  };
  return (
    <div className="two">
      {approval?.status === 'approved' ? <form className="panel" onSubmit={submit}>
        <h2>{editing ? 'Edit product' : 'List a product for sale'}</h2>
        <label className="field"><span>Product name</span><input required value={f.name} aria-invalid={!!nameError} onChange={set('name')} />{nameError && <small className="field-error">{nameError}</small>}</label>
        <label className="field"><span>Product image <small>(JPG, PNG or WebP, up to 5 MB)</small></span><input key={`${editing || 'new'}-${image?.name || 'empty'}`} type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setImage(e.target.files[0] || null)} /></label>
        {imagePreview && <img className="product-image-preview" src={imagePreview} alt="Product preview" />}
        <label className="field"><span>Category</span><select value={f.category} onChange={set('category')}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <div className="grid2">
          <Field label="Price (₹)" type="number" min="0" step="any" required value={f.price} onChange={set('price')} />
          <Field label="Sold per" hint="(kg, dozen…)" required value={f.unit} onChange={set('unit')} />
          <Field label="Stock available" type="number" min="0" step="any" required value={f.stock} onChange={set('stock')} />
        </div>
        <Msg m={m} />
        <button className="btn">{editing ? 'Save changes' : 'List product'}</button>
        {editing && <button type="button" className="ghost" onClick={() => { setEditing(null); setF(blank); setImage(null); setCurrentImage(''); setNameError(''); }}>Cancel</button>}
      </form> : approval ? <div className="panel farmer-verification-panel">
        <h2>{approval.status === 'pending' ? 'Verification under review' : 'Get approved to sell products'}</h2>
        {approval.status === 'pending' ? <><p>Your verification document and farming type have been submitted. You can use crop advice, disease detection, weather, and schemes while you wait.</p><p className="muted">Submitted {approval.appliedAt ? when(approval.appliedAt) : 'for review'}</p></> : <>
          {approval.status === 'rejected' && <div className="farmer-approval-rejection"><strong>Application rejected</strong><p>{approval.message || 'Please review your documents and submit a new application.'}</p></div>}
          <p>Before listing your first product, submit a verification document and tell us your type of farming. Admin approval is required to sell.</p>
          <form onSubmit={submitApplication}>
            <label className="field"><span>Type of farming</span><select required value={farmingType} onChange={(e) => setFarmingType(e.target.value)}><option value="">Select type of farming</option>{['Crop farming', 'Horticulture', 'Dairy', 'Livestock', 'Poultry', 'Fisheries', 'Mixed farming', 'Other'].map((type) => <option key={type}>{type}</option>)}</select></label>
            <label className="field"><span>Verification document <small>(PDF, JPG, or PNG, up to 5 MB)</small></span><input type="file" required accept="application/pdf,image/jpeg,image/png" onChange={(e) => setVerificationDoc(e.target.files[0] || null)} /></label>
            <Msg m={m} />
            <button className="btn" disabled={submittingApplication}>{submittingApplication ? 'Submitting…' : approval.status === 'rejected' ? 'Resubmit for approval' : 'Submit for approval'}</button>
          </form>
        </>}
      </div> : <div className="panel"><p>Loading farmer approval status…</p></div>}
      <div className="panel">
        <h2>Your products</h2>
        {list.length === 0 ? <p className="muted">Nothing listed yet. Add your first product on the left.</p> : list.map((p) => (
          <div key={p._id} className="row product-row">
            {p.imageUrl && <img className="product-thumb" src={p.imageUrl} alt={p.name} />}
            <span><strong>{p.name}</strong> <span className="muted">{p.category}</span><br />{money(p.price)} / {p.unit} · {p.stock} {p.unit} in stock<br /><span className={`availability-status ${p.available === false ? 'unavailable' : 'available'}`}>{p.available === false ? 'Not available' : 'Available'}</span></span>
            <span className="acts">
              {approval?.status === 'approved' && <>
              <span className="availability-control" role="group" aria-label={`${p.name} availability`}>
                <button type="button" className={`availability-choice ${p.available === false ? '' : 'on'}`} aria-pressed={p.available !== false} onClick={() => setAvailability(p, true)}>Available</button>
                <button type="button" className={`availability-choice ${p.available === false ? 'off' : ''}`} aria-pressed={p.available === false} onClick={() => setAvailability(p, false)}>Not available</button>
              </span>
              <button className="ghost" onClick={() => { setEditing(p._id); setF({ name: p.name, category: p.category, price: p.price, unit: p.unit, stock: p.stock }); setCurrentImage(p.imageUrl || ''); setImage(null); setNameError(''); }}>Edit</button>
              </>}
              <button className="ghost danger" onClick={() => del(p)}>Remove</button>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Orders() {
  const [list, setList] = useState(null);
  const [updating, setUpdating] = useState('');
  const [rejecting, setRejecting] = useState('');
  const [m, setM] = useMsg();
  const stages = [['received', 'Order received'], ['packed', 'Packed'], ['on_the_way', 'On the way'], ['delivered', 'Order delivered']];
  const load = () => api('/farmer/orders').then(setList).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  const updateDelivery = async (order, item, status) => {
    const key = `${order._id}:${item.product}`;
    setUpdating(key); setM('');
    try {
      await api(`/farmer/orders/${order._id}/items/${item.product}/delivery`, { method: 'PATCH', body: { status } });
      setList((current) => current.map((entry) => entry._id !== order._id ? entry : {
        ...entry,
        items: entry.items.map((line) => String(line.product) === String(item.product) ? { ...line, deliveryStatus: status } : line),
      }));
    } catch (err) { setM(err.message); }
    finally { setUpdating(''); }
  };
  const rejectOrder = async (order) => {
    if (!window.confirm('Reject the products in this order? The customer will be notified.')) return;
    setRejecting(order._id); setM('');
    try { await api(`/farmer/orders/${order._id}/reject`, { method: 'PATCH' }); await load(); }
    catch (err) { setM(err.message); }
    finally { setRejecting(''); }
  };
  if (!list) return <p>Loading…</p>;
  return (
    <div className="panel">
      <h2>Orders for your products</h2>
      <Msg m={m} />
      {list.length === 0 ? <p className="muted">No orders yet. They show up here when customers buy your products.</p> : list.map((o) => (
        <div key={o._id} className="order">
          <div className="farmer-order-heading"><div>
            <p className="row"><strong>{o.customer?.name || 'Customer'} {o.customer?.phone && `· ${o.customer.phone}`}</strong><span className="muted">{when(o.createdAt)}</span></p>
            <p className="muted">{o.paymentMethod === 'cod' ? 'Cash on delivery · Collect payment after delivery' : o.paymentStatus === 'review' ? 'Payment is under admin review' : 'Paid through Razorpay'}</p>
            {o.requestedDeliveryDate && <p className="muted">Customer requested delivery by {new Date(o.requestedDeliveryDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</p>}
          </div>
          <button className="ghost danger" type="button" onClick={() => rejectOrder(o)} disabled={rejecting === o._id || o.items.some((item) => item.deliveryStatus === 'rejected' || item.deliveryStatus === 'delivered')}>{rejecting === o._id ? 'Rejecting…' : 'Reject order'}</button></div>
          <p className="muted">Deliver to: {o.address}</p>
          {!o.hasPaymentAccount && <p className="payout-details-warning" role="status">Add your bank account details in Profile so the admin can pay your order earnings.</p>}
          {o.items.map((i, k) => <div className="farmer-delivery-item" key={k}>
            <p>{i.qty} {i.unit} {i.name} · {money(i.price * i.qty)}</p>
            <div className="delivery-stage-buttons" aria-label={`Delivery status for ${i.name}`}>
              {stages.map(([status, label]) => <button key={status} type="button" className={`delivery-stage-button ${i.deliveryStatus === status ? 'active' : ''}`} disabled={i.deliveryStatus === 'rejected' || updating === `${o._id}:${i.product}`} onClick={() => updateDelivery(o, i, status)}>{label}</button>)}
            </div>
          </div>)}
          {o.payout && <p className="muted">Your payout {money(o.payout.amount)} · {o.payout.status === 'distributed' ? `Distributed (${o.payout.reference})` : 'Awaiting admin distribution'}</p>}
        </div>
      ))}
    </div>
  );
}

function Enquiries() {
  const [list, setList] = useState(null);
  useEffect(() => { api('/farmer/enquiries').then(setList).catch(() => setList([])); }, []);
  if (!list) return <p>Loading…</p>;
  return <div className="panel">
    <h2>Customer enquiries</h2>
    {list.length === 0 ? <p className="muted">No enquiries yet. Customers can contact you from your product listings.</p> : list.map((item) => (
      <article className="order" key={item._id}>
        <p className="row"><strong>{item.customer?.name || 'Customer'} · {item.product?.name || 'Product'}</strong><span className="muted">{when(item.createdAt)}</span></p>
        <p>{item.message}</p>
        <p className="muted">{item.customer?.phone && <><a href={`tel:${item.customer.phone}`}>{item.customer.phone}</a> · </>}{item.customer?.location || ''}</p>
      </article>
    ))}
  </div>;
}

function Schemes() {
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('open');
  const [schemes, setSchemes] = useState(null);
  const [m, setM] = useMsg();
  useEffect(() => {
    const q = new URLSearchParams();
    if (category) q.set('category', category);
    if (status) q.set('status', status);
    setSchemes(null); setM('');
    api(`/farmer/schemes?${q}`).then(setSchemes).catch((e) => setM(e.message));
  }, [category, status]);
  return <div>
    <div className="scheme-filters">
      <label className="field"><span>Scheme category</span><select value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All categories</option>{['Equipment', 'Loans', 'Insurance', 'Seeds', 'Irrigation', 'Training', 'Other'].map((x) => <option key={x}>{x}</option>)}</select></label>
      <label className="field"><span>Deadline status</span><select value={status} onChange={(e) => setStatus(e.target.value)}><option value="open">Open for applications</option><option value="closed">Deadline passed</option><option value="">All schemes</option></select></label>
    </div>
    <Msg m={m} />
    {!schemes ? <p>Loading schemes…</p> : schemes.length === 0 ? <p className="muted">No schemes match these filters.</p> : <div className="products">
      {schemes.map((scheme) => {
        const deadline = new Date(scheme.deadline);
        const open = deadline >= new Date(new Date().setHours(0, 0, 0, 0));
        return <article className="product scheme-card" key={scheme._id}>
          {scheme.imageUrl && <img className="scheme-card-image" src={scheme.imageUrl} alt={scheme.title} />}
          <p className="scheme-category">{scheme.category}</p>
          <h2>{scheme.title}</h2>
          <p>{scheme.details}</p>
          {scheme.eligibility && <p><strong>Eligibility:</strong> {scheme.eligibility}</p>}
          <p><strong>Deadline:</strong> {deadline.toLocaleDateString('en-IN')}</p>
          {open ? <a className="btn" href={scheme.applicationUrl} target="_blank" rel="noopener noreferrer">Apply now</a> : <span className="pill off">Applications closed</span>}
        </article>;
      })}
    </div>}
  </div>;
}

const INDIAN_STATES = ['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry'];
const weatherText = (code) => ({ 0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Depositing rime fog', 51: 'Light drizzle', 53: 'Moderate drizzle', 55: 'Dense drizzle', 61: 'Light rain', 63: 'Moderate rain', 65: 'Heavy rain', 71: 'Light snow', 73: 'Moderate snow', 75: 'Heavy snow', 80: 'Light rain showers', 81: 'Moderate rain showers', 82: 'Heavy rain showers', 95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Thunderstorm with heavy hail' })[code] || 'Current conditions';

function Weather() {
  const [state, setState] = useState('');
  const [city, setCity] = useState('');
  const [weather, setWeather] = useState(null);
  const [place, setPlace] = useState('');
  const [busy, setBusy] = useState(false);
  const [m, setM] = useMsg();
  const search = async (e) => {
    e.preventDefault(); setM(''); setWeather(null);
    if (!state || !city.trim()) { setM('Choose a state and enter a city.'); return; }
    setBusy(true);
    try {
      const locationUrl = new URL('https://geocoding-api.open-meteo.com/v1/search');
      locationUrl.search = new URLSearchParams({ name: `${city.trim()}, ${state}, India`, count: '5', language: 'en', format: 'json' });
      const locationResponse = await fetch(locationUrl);
      if (!locationResponse.ok) throw new Error('Could not search for this location. Try again.');
      const matches = (await locationResponse.json()).results || [];
      const match = matches.find((x) => x.country_code === 'IN') || matches[0];
      if (!match) throw new Error('No matching city found. Check the spelling and selected state.');
      const weatherUrl = new URL('https://api.open-meteo.com/v1/forecast');
      weatherUrl.search = new URLSearchParams({ latitude: match.latitude, longitude: match.longitude, current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m', timezone: 'auto' });
      const weatherResponse = await fetch(weatherUrl);
      if (!weatherResponse.ok) throw new Error('Weather data is unavailable right now. Try again shortly.');
      setWeather((await weatherResponse.json()).current);
      setPlace(`${match.name}, ${match.admin1 || state}`);
    } catch (err) { setM(err.message || 'Could not load weather. Try again.'); }
    finally { setBusy(false); }
  };
  return <div className="weather-section">
    <form className="scheme-filters" onSubmit={search}>
      <label className="field"><span>State / Union territory</span><select value={state} onChange={(e) => { setState(e.target.value); setWeather(null); }} required><option value="">Select a state</option>{INDIAN_STATES.map((x) => <option key={x}>{x}</option>)}</select></label>
      <label className="field"><span>City</span><input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Enter city name" required /></label>
      <button className="btn" disabled={busy}>{busy ? 'Checking…' : 'Check weather'}</button>
    </form>
    <Msg m={m} />
    {weather && <article className="weather-card">
      <p className="muted">Current weather · {place}</p>
      <h2>{weatherText(weather.weather_code)}</h2>
      <p className="weather-temperature">{Math.round(weather.temperature_2m)}°C</p>
      <div className="weather-stats">
        <span>Feels like <strong>{Math.round(weather.apparent_temperature)}°C</strong></span>
        <span>Humidity <strong>{weather.relative_humidity_2m}%</strong></span>
        <span>Precipitation <strong>{weather.precipitation} mm</strong></span>
        <span>Wind <strong>{weather.wind_speed_10m} km/h</strong></span>
      </div>
      <p className="muted">Updated {new Date(weather.time).toLocaleString('en-IN')}</p>
      <p className="weather-attribution"><a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Weather data by Open-Meteo.com</a> · Location data by <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">GeoNames</a></p>
    </article>}
  </div>;
}

function FarmerApprovalNotice() {
  const [approval, setApproval] = useState(null);
  useEffect(() => {
    const refresh = () => api('/farmer/approval').then(setApproval).catch(() => {});
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => clearInterval(timer);
  }, []);
  if (!approval) return null;
  const status = approval.status || 'not_submitted';
  if (status === 'approved') return <aside className="farmer-approval-notice approved" role="status" aria-live="polite"><strong>Farmer account approved</strong><span>You can now list products in the marketplace.</span></aside>;
  if (status === 'pending') return <aside className="farmer-approval-notice pending" role="status" aria-live="polite"><strong>Verification in review</strong><span>Your farming tools remain available while the admin reviews your application.</span></aside>;
  if (status === 'rejected') return <aside className="farmer-approval-notice rejected" role="status" aria-live="polite"><strong>Farmer application rejected</strong><span>{approval.message || 'Open My products to review and resubmit your verification.'}</span></aside>;
  return <aside className="farmer-approval-notice pending" role="status"><strong>Product sales need admin approval</strong><span>Submit your farming type and verification document from My products. Other farmer tools are available now.</span></aside>;
}

export default function Farmer() {
  const [tab, setTab] = useState('crops');
  const { logout } = useAuth();
  const nav = useNavigate();
  return (
    <section className="farmer-layout">
      <aside className="farmer-sidebar" aria-label="Farmer navigation">
        <p className="farmer-sidebar-title">Farmer workspace</p>
        <nav className="farmer-sidebar-nav" aria-label="Workspace sections">
          {[[ 'crops', 'Crop advisor'], ['disease', 'Disease check'], ['products', 'My products'], ['orders', 'Orders'], ['enquiries', 'Enquiries'], ['schemes', 'Schemes'], ['weather', 'Weather'], ['profile', 'Profile']].map(([key, label]) =>
            <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{label}</button>
          )}
        </nav>
        <button className="farmer-logout" onClick={() => { logout(); nav('/'); }}>Log out</button>
      </aside>
      <div className="farmer-content">
        <h1>{({ crops: 'Crop advisor', disease: 'Disease check', products: 'My products', orders: 'Orders', enquiries: 'Customer enquiries', schemes: 'Government schemes', weather: 'Weather', profile: 'Profile' })[tab]}</h1>
      <FarmerApprovalNotice />
      {tab === 'crops' && <CropAdvisor />}
      {tab === 'disease' && <Disease />}
      {tab === 'products' && <Products />}
      {tab === 'orders' && <Orders />}
      {tab === 'enquiries' && <Enquiries />}
      {tab === 'schemes' && <Schemes />}
      {tab === 'weather' && <Weather />}
      {tab === 'profile' && <Profile />}
      </div>
    </section>
  );
}
