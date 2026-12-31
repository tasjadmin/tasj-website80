import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { formatEventDateTime } from '../utils/timezoneDateUtils';
import './Member.css';

const sample = process.env.NODE_ENV === 'development' && {
  first_name: 'Anika', last_name: 'Rao', email: 'anika@example.org',
  phone: '(856) 555-0142', address: '12 Example Lane', city: 'Marlton',
  state: 'New Jersey', zip_code: '08053', membership_type: 'Family', status: 'Active',
  emergency_contact: {name: 'Arun Rao', relationship: 'Spouse', phone: '(856) 555-0138'},
  events: [
    {id: 1, name: 'TASJ 5K Walk Run', event_date: '2026-06-21', event_time: '14:00:00'},
    {id: 2, name: 'Ugadi Celebrations 2026', event_date: '2026-04-18', event_time: '16:00:00'}
  ]
};

function Profile({ member, onExit, demo }) {
  const emergency = member.emergency_contact || {};
  const fields = {
    'Full name': [member.first_name, member.last_name].filter(Boolean).join(' '),
    Email: member.email, Phone: member.phone,
    Address: [member.address, member.city, member.state, member.zip_code].filter(Boolean).join(', '),
    'Emergency contact': [emergency.name, emergency.relationship, emergency.phone].filter(Boolean).join(' · ')
  };
  return <div className="mp-wrap">
    <div className="mp-top">
      <div><span className="mp-label">{demo ? 'Sample profile · Fictional data' : 'My membership'}</span>
        <h1>Welcome, {member.first_name || 'member'}</h1>
        <p className="mp-plan">{member.membership_type} membership · {member.status}</p>
      </div>
      <button onClick={onExit}>{demo ? 'Back to login' : 'Sign out'}</button>
    </div>
    <div className="mp-grid">
      <section><h2>Personal details</h2>
        <dl>{Object.entries(fields).map(([key,value]) => <div key={key}><dt>{key}</dt><dd>{value || 'Not provided'}</dd></div>)}</dl>
      </section>
      <section><h2>Events attended <span>{member.events.length}</span></h2>
        <p>Based on check-ins recorded by TASJ.</p>
        {!member.events.length && <p>No check-ins recorded yet.</p>}
        {member.events.map(event => {
          const when = formatEventDateTime(event.event_date, event.event_time);
          const content = <><span className="mp-date">{when.monthLabel}<b>{when.dayLabel}</b></span>
            <span><strong>{event.name}</strong><small>{when.dateLabel}</small>{event.location_name && <small>{event.location_name}</small>}</span></>;
          return demo ? <div key={event.id} className="mp-row">{content}</div> :
            <Link key={event.id} className="mp-row" to={'/events/' + event.id}>{content}</Link>;
        })}
        <Link className="mp-more" to="/events">Browse events →</Link>
      </section>
    </div>
  </div>;
}

export default function Member() {
  const [userId, setUserId] = useState(undefined);
  const [member, setMember] = useState(null);
  const [demo, setDemo] = useState(false);
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [mode, setMode] = useState(() => window.location.pathname === '/member/reset' ? 'reset' : 'login');
  const [notice, setNotice] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!supabase) { setUserId(null); return; }
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setMode('reset');
      setUserId(session?.user?.id || null);
      if (!session) setMember(null);
      if (session) setDemo(false);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!userId) return;
    let current = true;
    supabase.rpc('my_member_profile').then(({ data, error }) => {
      if (!current) return;
      setMember({ userId, data: error ? null : data, error: !!error });
    });
    return () => { current = false; };
  }, [userId]);

  function changeMode(next) {
    setMode(next);
    setMessage('');
    setNotice('');
    if (window.location.pathname === '/member/reset') window.history.replaceState(null, '', '/member');
  }

  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = new FormData(form);
    const password = values.get('password');
    const address = email.trim().toLowerCase();
    setNotice('');
    setMessage('');
    if (!supabase || process.env.REACT_APP_MEMBER_LOGIN_ENABLED !== 'true') {
      setMessage('Member login is unavailable on this preview.');
      return;
    }
    if (mode === 'reset' && password !== values.get('confirm')) {
      setMessage('Passwords do not match.');
      return;
    }
    setSending(true);
    try {
      const auth = supabase.auth;
      const origin = window.location.origin;
      let result;
      if (mode === 'forgot') {
        result = await auth.resetPasswordForEmail(address, { redirectTo: origin + '/member/reset' });
      } else if (mode === 'reset') {
        result = await auth.updateUser({ password });
      } else if (mode === 'setup') {
        result = await auth.signUp({ email: address, password, options: { emailRedirectTo: origin + '/member' } });
      } else {
        result = await auth.signInWithPassword({ email: address, password });
      }
      const { error } = result;
      if (error) {
        if (error.code === 'over_email_send_rate_limit') setMessage('TASJ has reached its email limit. No email was sent. Please try again in an hour.');
        else if (error.status === 429) setMessage('Too many requests. Please wait before trying again.');
        else if (error.code === 'user_already_exists') setMessage('If you already have an account, sign in or use Forgot password?');
        else if (error.code === 'user_not_found') setMessage('email is not registered');
        else if (error.code === 'invalid_credentials') setMessage('email is not registered or the password is incorrect');
        else if (error.code === 'email_not_confirmed') setMessage('Check your email to confirm your account first.');
        else if (['weak_password', 'same_password'].includes(error.code)) setMessage(error.message);
        else setMessage('Could not complete your request. Please try again later.');
        return;
      }
      if (mode === 'forgot') setNotice('A reset email is only sent for an existing account. Check your inbox and spam folder. If you have never signed in, use Set up a password.');
      if (mode === 'setup' && !result.data.session) {
        form.reset();
        if (result.data.user?.identities?.length === 0) {
          changeMode('forgot');
          setNotice('An existing account won’t receive a new signup email. Use the reset form below if you already registered.');
        } else {
          setNotice('Check your inbox to confirm your account. Existing accounts do not receive another signup email.');
        }
      }
      if (mode === 'reset') {
        changeMode('login');
        setNotice('Your password has been updated.');
      }
    } catch {
      setMessage('Connection failed. Please try again.');
    } finally { setSending(false); }
  }

  async function logout(unregistered = false) {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) { setMessage('Sign-out failed. Please try again.'); return; }
    changeMode('login');
    setMember(null);
    setUserId(null);
    setEmail('');
    if (unregistered) setMessage('email is not registered');
  }

  const reset = mode === 'reset';
  const forgot = mode === 'forgot';
  const setup = mode === 'setup';
  const login = mode === 'login';
  const alerts = <>{message && <p className="mp-error" role="alert">{message}</p>}
    {notice && <p className="mp-notice" role="status">{notice}</p>}</>;
  let body;
  if (demo && sample && !userId) {
    body = <Profile member={sample} demo onExit={() => setDemo(false)} />;
  } else if (userId === undefined || (userId && !reset && member?.userId !== userId)) {
    body = <p role="status">Loading your membership…</p>;
  } else if (userId && !reset) {
    body = <>{alerts}{member.data ? <Profile member={member.data} onExit={() => logout()} /> :
      <section><h1>My membership</h1>
        <p className="mp-error" role="alert">{member.error ? 'Your profile could not be loaded. Please try again later.' : 'email is not registered'}</p>
        <button onClick={() => logout(!member.error)}>Back to login</button></section>}</>;
  } else {
    body = <section className="mp-login">
      <span className="mp-label">TASJ membership</span>
      <h1>{forgot ? 'Forgot password?' : reset ? 'Reset password' : setup ? 'Set up a password' : 'Member login'}</h1>
      <p>{forgot ? 'Enter your membership email to receive a password reset link.' :
        setup ? 'Use the email on your membership and confirm your account by email.' :
        reset ? (userId ? 'Choose a new password for your account.' : 'This link is invalid or expired. Request a new reset link.') :
        'Sign in to view your personal details and event history.'}</p>
      {reset && !userId ? <button onClick={() => changeMode('forgot')}>Request a new link</button> :
      <form key={mode} onSubmit={submit}>
        {alerts}
        {!reset && <>
          <label htmlFor="member-email">Membership email</label>
          <input id="member-email" type="email" autoComplete="username" required placeholder="name@example.com"
            value={email} onChange={e => {setEmail(e.target.value); setMessage(''); setNotice('');}} />
        </>}
        {!forgot && <>
          <label htmlFor="member-password">{login ? 'Password' : 'New password'}</label>
          <input id="member-password" type="password" name="password" required minLength={login ? 1 : 8}
            autoComplete={login ? 'current-password' : 'new-password'} placeholder={login ? 'Enter your password' : 'At least 8 characters'} />
        </>}
        {reset && <>
          <label htmlFor="member-confirm">Confirm password</label>
          <input id="member-confirm" type="password" name="confirm" required autoComplete="new-password" />
        </>}
        {login && <button type="button" className="mp-text mp-forgot" disabled={sending}
          onClick={() => changeMode('forgot')}>Forgot password?</button>}
        <button type="submit" disabled={sending}>{sending ? 'Please wait…' : forgot ? 'Send reset link' :
          reset ? 'Save new password' : setup ? 'Create password' : 'Sign in'}</button>
      </form>}
      {login ? <>
        <p>First time here? <button className="mp-text" disabled={sending} onClick={() => changeMode('setup')}>Set up a password</button></p>
        <p>New to TASJ? <Link to="/membership">Become a member</Link></p>
        {sample && <button className="mp-sample" disabled={sending} onClick={() => {changeMode('login'); setDemo(true);}}>Preview sample profile →</button>}
      </> : <>
        {setup && <p><button className="mp-text" disabled={sending} onClick={() => changeMode('forgot')}>Forgot password?</button></p>}
        {forgot && <p><button className="mp-text" disabled={sending} onClick={() => changeMode('setup')}>Set up a password</button></p>}
        <button className="mp-text" disabled={sending} onClick={() => reset && userId ? logout() : changeMode('login')}>Back to login</button>
      </>}
    </section>;
  }
  return <main className="member-portal">{body}</main>;
}
