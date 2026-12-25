import test from 'node:test';
import assert from 'node:assert/strict';
import {validateConfig,appendBounded,normalizeTimeout,isCommandEnvelope} from '../src/agent-core.js';
test('requires HTTPS gateway and device credentials',()=>{assert.throws(()=>validateConfig({gatewayUrl:'http://example.com',deviceId:'x',deviceToken:'y'}));assert.throws(()=>validateConfig({gatewayUrl:'https://example.com'}));assert.equal(validateConfig({gatewayUrl:'https://example.com/',deviceId:'x',deviceToken:'y'}).base,'https://example.com');});
test('bounds command output',()=>{assert.equal(appendBounded('abc','def',5),'abcde');});
test('clamps command timeout',()=>{assert.equal(normalizeTimeout(0),30);assert.equal(normalizeTimeout(999),120);assert.equal(normalizeTimeout(-1),1);});
test('accepts only bounded command envelopes',()=>{assert.equal(isCommandEnvelope({id:'1',command:'Get-Date'}),true);assert.equal(isCommandEnvelope({id:'1',command:''}),false);assert.equal(isCommandEnvelope({id:1,command:'x'}),false);});
