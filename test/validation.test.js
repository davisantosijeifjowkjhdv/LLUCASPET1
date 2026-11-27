import test from 'node:test';
import assert from 'node:assert/strict';
import {validate,isUUID,nextDue,petRules,healthRules} from '../lib/validation.js';
test('whitelist and required fields',()=>{assert.deepEqual(validate({name:' Rex ',type:'dog',user_id:'other'},petRules,['name','type']),{name:'Rex',type:'dog'});assert.throws(()=>validate({name:'x'},petRules,['name','type']));assert.throws(()=>validate({age:-1},petRules))});
test('health validation',()=>{assert.throws(()=>validate({weight:'5'},healthRules));assert.deepEqual(validate({notes:'ok',created_by:'other'},healthRules),{notes:'ok'})});
test('UUID and recurrence',()=>{assert.ok(isUUID('00000000-0000-0000-0000-000000000000'));assert.ok(!isUUID(['x']));assert.equal(nextDue('monthly',new Date('2026-01-31T10:00:00Z')),'2026-02-28T10:00:00.000Z')});
