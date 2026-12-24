import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pause, startSite } from './helpers.js';
import { Conversation } from '../src/models/Conversation.js';

test('stopping lets whatever is under way finish, emails included', async (t) => {
  const site = await startSite();
  t.after(() => site.stop());
  const [seller, buyer] = [await site.person(), await site.person()];
  const { id } = await site.listing(seller);

  const update = Conversation.findOneAndUpdate.bind(Conversation);
  t.mock.method(Conversation, 'findOneAndUpdate', async (...args) => {
    await pause(150);
    return update(...args);
  });
  const claim = Conversation.updateOne.bind(Conversation);
  t.mock.method(Conversation, 'updateOne', async (...args) => {
    await pause(150);
    return claim(...args);
  });
  const asking = buyer.post(`/api/listings/${id}/messages`, { text: 'Hi', clientId: 'hi' });
  await pause(50);
  await site.close();
  assert.equal((await asking).status, 201);
  assert.equal(site.mailTo(seller.email).length, 1);
});
