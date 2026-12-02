import { useEffect, useState } from 'react';
import { api, when } from '../api.js';
import { Msg, Tabs, useMsg } from '../ui.jsx';

const SOILS = ['Alluvial', 'Black', 'Red', 'Laterite', 'Sandy', 'Clay', 'Loamy'];
const SEASONS = ['Kharif', 'Rabi', 'Zaid', 'Perennial'];
const SCHEME_CATEGORIES = ['Equipment', 'Loans', 'Insurance', 'Seeds', 'Irrigation', 'Training', 'Other'];

function SchemeManagement() {
  const empty = { title: '', category: 'Other', details: '', eligibility: '', deadline: '', applicationUrl: '' };
  const [schemes, setSchemes] = useState(null);
  const [form, setForm] = useState(empty);
  const [image, setImage] = useState(null);
  const [currentImage, setCurrentImage] = useState('');
  const [imagePreview, setImagePreview] = useState('');
  const [editing, setEditing] = useState(null);
  const [m, setM] = useMsg();
  const load = () => api('/admin/schemes').then(setSchemes).catch((e) => setM(e.message));
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!image) { setImagePreview(currentImage); return; }
    const url = URL.createObjectURL(image); setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image, currentImage]);
  const submit = async (e) => {
    e.preventDefault(); setM('');
    try {
      const data = new FormData();
      Object.entries(form).forEach(([key, value]) => data.append(key, value));
      if (image) data.append('image', image);
      await api(editing ? `/admin/schemes/${editing}` : '/admin/schemes', { method: editing ? 'PUT' : 'POST', form: data });
      setForm(empty); setImage(null); setCurrentImage(''); setEditing(null); setM(editing ? 'Scheme updated' : 'Scheme added', 'ok'); load();
    } catch (err) { setM(err.message); }
  };
  const edit = (scheme) => {
    setEditing(scheme._id);
    setCurrentImage(scheme.imageUrl || ''); setImage(null);
    setForm({ title: scheme.title, category: scheme.category, details: scheme.details, eligibility: scheme.eligibility || '', deadline: scheme.deadline.slice(0, 10), applicationUrl: scheme.applicationUrl });
  };
  const remove = async (scheme) => {
    if (!window.confirm(`Remove the ${scheme.title} scheme?`)) return;
    try { await api(`/admin/schemes/${scheme._id}`, { method: 'DELETE' }); load(); } catch (err) { setM(err.message); }
  };
  return <div className="admin-crops">
    <form className="panel" onSubmit={submit}>
      <h2>{editing ? 'Edit scheme' : 'Add a scheme'}</h2>
      <label className="field"><span>Scheme title</span><input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
      <label className="field"><span>Category</span><select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{SCHEME_CATEGORIES.map((x) => <option key={x}>{x}</option>)}</select></label>
      <label className="field"><span>Scheme image <small>(JPG, PNG or WebP, up to 5 MB)</small></span><input key={`${editing || 'new'}-${image?.name || 'empty'}`} type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setImage(e.target.files[0] || null)} /></label>
      {imagePreview && <img className="scheme-image-preview" src={imagePreview} alt="Scheme preview" />}
      <label className="field"><span>Details</span><textarea rows="4" required value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} /></label>
      <label className="field"><span>Eligibility</span><textarea rows="2" value={form.eligibility} onChange={(e) => setForm({ ...form, eligibility: e.target.value })} /></label>
      <label className="field"><span>Application deadline</span><input type="date" required value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} /></label>
      <label className="field"><span>Application link</span><input type="url" placeholder="https://…" required value={form.applicationUrl} onChange={(e) => setForm({ ...form, applicationUrl: e.target.value })} /></label>
      <Msg m={m} /><button className="btn">{editing ? 'Save scheme' : 'Add scheme'}</button>
      {editing && <button type="button" className="ghost" onClick={() => { setEditing(null); setForm(empty); setImage(null); setCurrentImage(''); }}>Cancel</button>}
    </form>
    <div className="panel"><h2>Managed schemes</h2>
      {!schemes ? <p>Loading…</p> : schemes.length === 0 ? <p className="muted">No schemes added yet.</p> : schemes.map((scheme) => <div className="row" key={scheme._id}>
        {scheme.imageUrl && <img className="crop-list-thumb" src={scheme.imageUrl} alt={scheme.title} />}
        <span><strong>{scheme.title}</strong><br /><span className="muted">{scheme.category} · deadline {new Date(scheme.deadline).toLocaleDateString('en-IN')}</span></span>
        <span className="acts"><button className="ghost" onClick={() => edit(scheme)}>Edit</button><button className="ghost danger" onClick={() => remove(scheme)}>Remove</button></span>
      </div>)}
    </div>
  </div>;
}

function CropManagement() {
  const empty = { name: '', soilTypes: [], seasons: [], description: '' };
  const [crops, setCrops] = useState(null);
  const [form, setForm] = useState(empty);
  const [image, setImage] = useState(null);
  const [currentImage, setCurrentImage] = useState('');
  const [imagePreview, setImagePreview] = useState('');
  const [editing, setEditing] = useState(null);
  const [m, setM] = useMsg();
  const load = () => api('/admin/crops').then(setCrops).catch((e) => setM(e.message));
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!image) { setImagePreview(currentImage); return; }
    const url = URL.createObjectURL(image); setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image, currentImage]);
  const toggle = (key, value) => setForm({ ...form, [key]: form[key].includes(value) ? form[key].filter((x) => x !== value) : [...form[key], value] });
  const submit = async (e) => {
    e.preventDefault(); setM('');
    try {
      const data = new FormData();
      data.append('name', form.name); data.append('description', form.description);
      form.soilTypes.forEach((x) => data.append('soilTypes', x));
      form.seasons.forEach((x) => data.append('seasons', x));
      if (image) data.append('image', image);
      await api(editing ? `/admin/crops/${editing}` : '/admin/crops', { method: editing ? 'PUT' : 'POST', form: data });
      setForm(empty); setImage(null); setCurrentImage(''); setEditing(null); setM(editing ? 'Crop updated' : 'Crop added', 'ok'); load();
    } catch (err) { setM(err.message); }
  };
  const remove = async (crop) => {
    if (!window.confirm(`Remove ${crop.name} from crop recommendations?`)) return;
    try { await api(`/admin/crops/${crop._id}`, { method: 'DELETE' }); load(); } catch (err) { setM(err.message); }
  };
  return <div className="admin-crops">
    <form className="panel" onSubmit={submit}>
      <h2>{editing ? 'Edit crop' : 'Add a crop'}</h2>
      <label className="field"><span>Crop name</span><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
      <label className="field"><span>Crop image <small>(JPG, PNG or WebP, up to 5 MB)</small></span><input key={`${editing || 'new'}-${image?.name || 'empty'}`} type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setImage(e.target.files[0] || null)} /></label>
      {imagePreview && <img className="crop-image-preview" src={imagePreview} alt="Crop preview" />}
      <fieldset className="choice-field"><legend>Suitable soil types</legend>{SOILS.map((x) => <label key={x}><input type="checkbox" checked={form.soilTypes.includes(x)} onChange={() => toggle('soilTypes', x)} /> {x}</label>)}</fieldset>
      <fieldset className="choice-field"><legend>Growing seasons</legend>{SEASONS.map((x) => <label key={x}><input type="checkbox" checked={form.seasons.includes(x)} onChange={() => toggle('seasons', x)} /> {x}</label>)}</fieldset>
      <label className="field"><span>Description</span><textarea rows="2" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
      <Msg m={m} /><button className="btn">{editing ? 'Save crop' : 'Add crop'}</button>
      {editing && <button type="button" className="ghost" onClick={() => { setEditing(null); setForm(empty); setImage(null); setCurrentImage(''); }}>Cancel</button>}
    </form>
    <div className="panel"><h2>Managed crops</h2>
      {!crops ? <p>Loading…</p> : crops.length === 0 ? <p className="muted">No crops added yet.</p> : crops.map((crop) => <div className="row" key={crop._id}>
        {crop.imageUrl && <img className="crop-list-thumb" src={crop.imageUrl} alt={crop.name} />}
        <span><strong>{crop.name}</strong><br /><span className="muted">{crop.soilTypes.join(', ')} · {crop.seasons.join(', ')}</span>{crop.description && <><br />{crop.description}</>}</span>
        <span className="acts"><button className="ghost" onClick={() => { setEditing(crop._id); setForm({ name: crop.name, soilTypes: crop.soilTypes, seasons: crop.seasons, description: crop.description || '' }); setCurrentImage(crop.imageUrl || ''); setImage(null); }}>Edit</button><button className="ghost danger" onClick={() => remove(crop)}>Remove</button></span>
      </div>)}
    </div>
  </div>;
}

export default function Admin() {
  const [role, setRole] = useState('farmer');
  const [page, setPage] = useState('users');
  const [users, setUsers] = useState(null);
  const [stats, setStats] = useState(null);
  const [m, setM] = useMsg();
  const loadStats = () => api('/admin/stats').then(setStats).catch(() => {});
  const load = () => { setUsers(null); api(`/admin/users?role=${role}`).then(setUsers).catch((e) => setM(e.message)); };
  useEffect(load, [role]);
  useEffect(() => { loadStats(); }, []);
  const toggle = async (u) => {
    try { await api(`/admin/users/${u._id}/status`, { method: 'PATCH', body: { active: !u.active } }); load(); } catch (e) { setM(e.message); }
  };
  const del = async (u) => {
    const extra = u.role === 'farmer' ? ' Their products will be removed too.' : '';
    if (!window.confirm(`Permanently delete ${u.name}?${extra}`)) return;
    try { await api(`/admin/users/${u._id}`, { method: 'DELETE' }); load(); loadStats(); } catch (e) { setM(e.message); }
  };
  return (
    <section className="admin-layout">
      <h1>Admin console</h1>
      {stats && <p className="stats"><span><b>{stats.farmers}</b> farmers</span><span><b>{stats.customers}</b> customers</span><span><b>{stats.products}</b> products</span><span><b>{stats.orders}</b> orders</span></p>}
      <Tabs value={page} onChange={setPage} tabs={[['users', 'Users'], ['crops', 'Crops'], ['schemes', 'Schemes']]} />
      {page === 'crops' ? <CropManagement /> : page === 'schemes' ? <SchemeManagement /> : <>
      <Tabs value={role} onChange={setRole} tabs={[['farmer', 'Farmers'], ['customer', 'Customers']]} />
      <Msg m={m} />
      <div className="panel scroll">
        {!users ? <p>Loading…</p> : users.length === 0 ? <p className="muted">No {role}s have registered yet.</p> : (
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Location</th><th>Joined</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u._id}>
                  <td>{u.name}</td><td>{u.email}</td><td>{u.phone || '–'}</td><td>{u.location || '–'}</td><td>{when(u.createdAt)}</td>
                  <td><span className={`pill ${u.active ? 'ok' : 'off'}`}>{u.active ? 'Active' : 'Deactivated'}</span></td>
                  <td className="acts">
                    <button className="ghost" onClick={() => toggle(u)}>{u.active ? 'Deactivate' : 'Activate'}</button>
                    <button className="ghost danger" onClick={() => del(u)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      </>}
    </section>
  );
}
