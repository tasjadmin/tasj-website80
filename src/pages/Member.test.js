import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Member from './Member';
import { supabase } from '../lib/supabase';
// CRA's Jest resolver cannot resolve the React Router 7 /dom subpath.
jest.mock('react-router-dom', () => {
  global.TextEncoder = require('util').TextEncoder;
  return jest.requireActual('react-router');
});
jest.mock('../lib/supabase', () => ({supabase:{auth:{
  onAuthStateChange:jest.fn(), signInWithPassword:jest.fn(), resetPasswordForEmail:jest.fn(), updateUser:jest.fn(), signUp:jest.fn()
},rpc:jest.fn()}}));
const auth = supabase.auth;
function mount(session=null){
  process.env.REACT_APP_MEMBER_LOGIN_ENABLED='true';
  auth.onAuthStateChange.mockImplementation(cb=>{
    cb('INITIAL_SESSION',session);
    return {data:{subscription:{unsubscribe:jest.fn()}}};
  });
  render(<MemoryRouter><Member /></MemoryRouter>);
}
const fill=(label,value)=>fireEvent.change(screen.getByLabelText(label),{target:{value}});
test('unknown email appears above membership email', async()=>{
  mount();
  auth.signInWithPassword.mockResolvedValue({error:{code:'user_not_found'}});
  fill('Membership email','member@example.org');
  fill('Password','test-only');
  fireEvent.click(screen.getByText('Sign in'));
  const alert=await screen.findByRole('alert');
  expect(alert.textContent).toBe('email is not registered');
  expect(alert.nextElementSibling.textContent).toBe('Membership email');
});
test('forgot password requests a reset link',async()=>{
  mount();
  auth.resetPasswordForEmail.mockResolvedValue({error:null});
  fireEvent.click(screen.getByText('Forgot password?'));
  fill('Membership email','member@example.org');
  fireEvent.click(screen.getByText('Send reset link'));
  await screen.findByText(/check your inbox/i);
  expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('member@example.org',{redirectTo:window.location.origin+'/member/reset'});
});
test('reports the provider email limit',async()=>{
  mount();
  auth.resetPasswordForEmail.mockResolvedValue({error:{status:429,code:'over_email_send_rate_limit'}});
  fireEvent.click(screen.getByText('Forgot password?'));
  fill('Membership email','member@example.org');
  fireEvent.click(screen.getByText('Send reset link'));
  expect((await screen.findByRole('alert')).textContent).toContain('No email was sent');
});
test('repeated signup offers password recovery without sending automatically',async()=>{
  mount();
  auth.signUp.mockResolvedValue({data:{user:{identities:[]}}});
  expect(screen.getByText('First time here? Click Forgot password.').tagName).toBe('P');
  expect(screen.queryByText('Set up a password')).toBeNull();
  fireEvent.click(screen.getByText('Forgot password?'));
  fireEvent.click(screen.getByText('Set up a password'));
  fill('Membership email','member@example.org');
  fill('New password','sample-only');
  fireEvent.click(screen.getByText('Create password'));
  await screen.findByText('Send reset link');
  expect(auth.resetPasswordForEmail).not.toHaveBeenCalled();
});
test('recovery updates password and returns to profile',async()=>{
  window.history.replaceState(null,'','/member/reset');
  supabase.rpc.mockResolvedValue({data:{first_name:'Test',events:[]}});
  auth.updateUser.mockResolvedValue({error:null});
  mount({user:{id:'test'}});
  fill('New password','sample-only');
  fill('Confirm password','sample-only');
  fireEvent.click(screen.getByText('Save new password'));
  await screen.findByText('Welcome, Test');
  expect(auth.updateUser).toHaveBeenCalledWith({password:'sample-only'});
});
