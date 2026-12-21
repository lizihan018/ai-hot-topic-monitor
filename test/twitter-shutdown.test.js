const { test } = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const scraper = require('../src/services/scraper');

function shutdown() {
  throw Object.assign(new Error('Gone'), { response: { status: 410, data: { code: 'service_discontinued' } } });
}

test('停服后跳过同一服务的趋势回退，不再返回模拟搜索结果', async t => {
  const post = t.mock.method(axios, 'post', shutdown);
  const get = t.mock.method(axios, 'get', shutdown);
  assert.deepEqual(await scraper.searchTwitter('AI'), []);
  assert.equal(post.mock.callCount(), 1);
  assert.equal(get.mock.callCount(), 0);
});

test('趋势停服时全平台热点保留微博数据，不混入示例推文', async t => {
  t.mock.method(axios, 'get', async url => {
    if (url.includes('api.twitterapi.io')) shutdown();
    if (url.includes('weibo.com')) return { data: { data: { realtime: [{ word: '测试热点' }] } } };
    return { data: '' };
  });
  const topics = await scraper.getAllTrends();
  assert.ok(topics.some(topic => topic.title === '测试热点' && topic.source === '微博'));
  assert.ok(!topics.some(topic => topic.source === 'Twitter'));
});

test('只有搜索端点失效时仍可回退到趋势接口', async t => {
  t.mock.method(axios, 'post', async () => {
    throw Object.assign(new Error('Gone'), { response: { status: 410, data: { code: 'endpoint_removed' } } });
  });
  t.mock.method(axios, 'get', async () => ({ data: { trends: [{ trend: { name: 'AI 新闻' } }] } }));
  const results = await scraper.searchTwitter('AI');
  assert.deepEqual(results.map(item => item.title), ['AI 新闻']);
});
