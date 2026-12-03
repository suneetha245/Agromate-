import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Msg, useMsg } from '../ui.jsx';

export default function Profile() {
  const { updateUser } = useAuth();
  const [profile, setProfile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [m, setM] = useMsg();
  useEffect(() => { api('/profile').then((data) => setProfile(data.profile)).catch((err) => setM(err.message)); }, []);
  const update = (key) => (event) => setProfile((current) => ({ ...current, [key]: event.target.value }));
  const save = async (event) => {
    event.preventDefault(); setBusy(true); setM('');
    try {
      const data = await api('/profile', { method: 'PATCH', body: profile });
      setProfile(data.profile);
      updateUser(data.user);
      setM('Profile details saved.', 'ok');
    } catch (err) { setM(err.message); }
    finally { setBusy(false); }
  };
  if (!profile) return <div className="panel"><p>Loading profile…</p><Msg m={m} /></div>;
  const farmer = profile.role === 'farmer';
  const approved = farmer && profile.farmerApprovalStatus === 'approved';
  const hasPaymentAccount = Boolean(profile.bankAccountHolder && profile.bankName && profile.bankAccountNumber && profile.bankIfsc);
  return <form className="panel profile-panel" onSubmit={save}>
    <div className="profile-heading"><div><p className="eyebrow">Your account</p><h2>Profile details</h2></div>{farmer && <span className={`pill ${approved ? 'ok' : 'off'}`}>{profile.farmerApprovalStatus || 'not submitted'}</span>}</div>
    <div className="profile-fields">
      <label className="field"><span>Full name</span><input required value={profile.name} onChange={update('name')} /></label>
      <label className="field"><span>Email</span><input required type="email" value={profile.email} onChange={update('email')} /></label>
      <label className="field"><span>Phone number</span><input required type="tel" value={profile.phone} onChange={update('phone')} /></label>
      <label className="field"><span>{farmer ? 'Farm location' : 'City'}</span><input required value={profile.location} onChange={update('location')} /></label>
    </div>
    {approved ? <section className="payout-account-section">
      <h3>Farmer payment account</h3>
      <p className="muted">Add the bank details admins need to distribute your product earnings. These details are visible only to you and admins managing payouts.</p>
      {!hasPaymentAccount && <p className="payout-details-warning" role="status">Add your complete bank account details to receive payments for your orders.</p>}
      <div className="profile-fields">
        <label className="field"><span>Account holder name</span><input required autoComplete="off" value={profile.bankAccountHolder} onChange={update('bankAccountHolder')} /></label>
        <label className="field"><span>Bank name</span><input required autoComplete="off" value={profile.bankName} onChange={update('bankName')} /></label>
        <label className="field"><span>Account number</span><input required inputMode="numeric" autoComplete="off" value={profile.bankAccountNumber} onChange={update('bankAccountNumber')} /></label>
        <label className="field"><span>IFSC code</span><input required autoComplete="off" maxLength="11" value={profile.bankIfsc} onChange={update('bankIfsc')} /></label>
      </div>
    </section> : farmer && <p className="muted profile-payout-note">Bank payment details become available after the admin approves your farmer account.</p>}
    <Msg m={m} />
    <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button>
  </form>;
}
