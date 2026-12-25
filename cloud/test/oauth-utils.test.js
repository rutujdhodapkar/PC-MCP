import test from 'node:test';
import assert from 'node:assert/strict';
import {validRedirect,pkceChallenge,verifyPkce,parseScopes} from '../src/oauth-utils.js';
test('redirect URI policy accepts HTTPS and loopback only',()=>{assert.equal(validRedirect('https://client.example/callback'),true);assert.equal(validRedirect('http://127.0.0.1:3000/cb'),true);assert.equal(validRedirect('http://evil.example/cb'),false);assert.equal(validRedirect('javascript:alert(1)'),false);});
test('PKCE S256 verifier matches challenge',()=>{const v='a'.repeat(43),c=pkceChallenge(v);assert.equal(verifyPkce(v,c),true);assert.equal(verifyPkce('b'.repeat(43),c),false);});
test('scopes are allow-listed and deduplicated',()=>{assert.deepEqual(parseScopes('pc:read pc:command pc:read admin'),['pc:read','pc:command']);});
