const axios = require('axios');
const cheerio = require('cheerio');

// Twitter API 配置 (twitterapi.io)
const TWITTER_API_KEY = process.env.TWITTER_API_KEY || '';
const TWITTER_BASE_URL = 'https://api.twitterapi.io';

// User-Agent 模拟浏览器
const headers = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
};

// ==================== 搜索引擎爬虫 ====================

// 搜索网页
async function searchWeb(keyword) {
  const results = [];

  try {
    // 使用 Bing 搜索 (模拟)
    const searchUrl = `https://www.bing.com/search?q=${encodeURIComponent(keyword)}&count=20`;

    const response = await axios.get(searchUrl, {
      headers,
      timeout: 10000
    });

    const $ = cheerio.load(response.data);

    // 解析搜索结果
    $('li.b_algo').each((i, el) => {
      if (i >= 10) return;

      const title = $(el).find('h2 a').text().trim();
      const url = $(el).find('h2 a').attr('href');
      const summary = $(el).find('p').text().trim();

      if (title && url) {
        results.push({
          title: title.slice(0, 200),
          summary: summary.slice(0, 300),
          url,
          source: 'Web',
          hotness: Math.floor(Math.random() * 40) + 60 // 60-100
        });
      }
    });
  } catch (error) {
    console.error('Web搜索错误:', error.message);
  }

  // 如果搜索失败，使用模拟数据
  if (results.length === 0) {
    return getMockSearchResults(keyword);
  }

  return results;
}

// 获取网页热点
async function getWebTrends() {
  const trends = [];

  try {
    // 模拟获取科技新闻
    const sources = [
      { name: 'TechCrunch', url: 'https://techcrunch.com/feed/' },
      { name: '36kr', url: 'https://36kr.com/newsflashes' }
    ];

    for (const source of sources) {
      try {
        const response = await axios.get(source.url, {
          headers,
          timeout: 8000
        });

        const $ = cheerio.load(response.data);

        // 解析文章标题
        $('article h2, .post-title, .entry-title').each((i, el) => {
          if (i >= 5) return;

          const title = $(el).text().trim();
          if (title.length > 10) {
            trends.push({
              title: title.slice(0, 200),
              url: $(el).find('a').attr('href') || '',
              source: source.name,
              hotness: Math.floor(Math.random() * 30) + 70,
              category: 'tech'
            });
          }
        });
      } catch {
        continue;
      }
    }
  } catch (error) {
    console.error('获取网页趋势失败:', error.message);
  }

  return trends.length > 0 ? trends : getMockTrends();
}

// ==================== Twitter API ====================

// 简单的速率限制
let lastTwitterRequest = 0;
const TWITTER_RATE_LIMIT = 5000; // 5秒

async function waitForRateLimit() {
  const now = Date.now();
  const timeSinceLastRequest = now - lastTwitterRequest;
  if (timeSinceLastRequest < TWITTER_RATE_LIMIT) {
    console.log('⏳ Twitter API 速率限制，等待...');
    await new Promise(resolve => setTimeout(resolve, TWITTER_RATE_LIMIT - timeSinceLastRequest));
  }
  lastTwitterRequest = Date.now();
}

function isTwitterDiscontinued(error) {
  return error.response?.status === 410 && error.response.data?.code === 'service_discontinued';
}

// 搜索 Twitter
async function searchTwitter(keyword) {
  const results = [];

  try {
    await waitForRateLimit();
    console.log('🔍 正在调用 Twitter API...');

    // 尝试使用 /twitter/tweet/searchv2 端点
    try {
      const response = await axios.post(
        `${TWITTER_BASE_URL}/twitter/tweet/searchv2`,
        {
          query: keyword,
          count: 10,
          max_results: 10
        },
        {
          headers: {
            'x-api-key': TWITTER_API_KEY,
            'Content-Type': 'application/json'
          },
          timeout: 15000
        }
      );

      console.log('📬 Twitter API 响应状态:', response.status);

      // 处理搜索响应
      if (response.data?.data) {
        const tweets = response.data.data.tweets || response.data.data || [];
        for (const tweet of tweets.slice(0, 10)) {
          results.push({
            title: tweet.text?.slice(0, 200) || tweet.content?.slice(0, 200) || '无标题',
            summary: '',
            url: `https://twitter.com/i/web/status/${tweet.id}`,
            source: 'Twitter',
            hotness: tweet.public_metrics?.like_count || tweet.like_count
              ? Math.min(100, Math.floor((tweet.public_metrics?.like_count || tweet.like_count) / 10))
              : 50
          });
        }
      }
    } catch (searchError) {
      if (isTwitterDiscontinued(searchError)) throw searchError;
      // 如果专门的搜索 API 不可用，尝试使用趋势搜索
      console.log('搜索 API 不可用，尝试趋势搜索...');

      const response = await axios.get(
        `${TWITTER_BASE_URL}/twitter/trends?woeid=23424977`,
        {
          headers: { 'x-api-key': TWITTER_API_KEY },
          timeout: 10000
        }
      );

      if (response.data?.trends) {
        // 过滤与关键词相关的趋势
        const keywordLower = keyword.toLowerCase();
        const relevantTrends = response.data.trends
          .filter(item => {
            const name = item.trend?.name?.toLowerCase() || '';
            return name.includes(keywordLower) || keywordLower.includes(name);
          })
          .slice(0, 10);

        // 如果没有相关的，使用前10个趋势
        const trendsToUse = relevantTrends.length > 0
          ? relevantTrends
          : response.data.trends.slice(0, 10);

        for (const item of trendsToUse) {
          const trend = item.trend;
          results.push({
            title: trend?.name || '趋势话题',
            summary: `相关查询: ${trend?.target?.query || ''}`,
            url: `https://twitter.com/search?q=${encodeURIComponent(trend?.target?.query || trend?.name)}`,
            source: 'Twitter',
            hotness: trend?.rank ? Math.max(1, 100 - (trend.rank - 1) * 3) : 50
          });
        }
      }
    }
  } catch (error) {
    // 如果 Twitter API 失败，打印详细错误
    const errMsg = error.response?.data || error.message;
    console.log('❌ Twitter API 错误:', typeof errMsg === 'string' ? errMsg : JSON.stringify(errMsg).slice(0, 200));

    // 整个服务已停用，不让示例推文进入关键词通知。
    if (isTwitterDiscontinued(error)) return [];
    // 返回模拟的 Twitter 结果
    results.push(...getMockTwitterResults(keyword));
  }

  return results;
}

// 获取 Twitter 趋势
async function getTwitterTrends() {
  const trends = [];

  try {
    // 使用正确的 Twitter 趋势 API 端点
    // WOEID: 1=全球, 23424977=美国, 23424856=日本, 2151845=北京, 2161854=上海
    const woeid = 23424977; // 美国趋势

    const response = await axios.get(
      `${TWITTER_BASE_URL}/twitter/trends?woeid=${woeid}`,
      {
        headers: { 'x-api-key': TWITTER_API_KEY },
        timeout: 10000
      }
    );

    console.log('📬 Twitter 趋势 API 响应状态:', response.status);

    if (response.data?.trends) {
      for (const item of response.data.trends.slice(0, 15)) {
        const trend = item.trend;
        if (trend?.name) {
          trends.push({
            title: trend.name,
            url: `https://twitter.com/search?q=${encodeURIComponent(trend.target?.query || trend.name)}`,
            source: 'Twitter',
            hotness: trend.rank ? Math.max(1, 100 - (trend.rank - 1) * 3) : 70,
            category: 'AI'
          });
        }
      }
    }
  } catch (error) {
    console.log('Twitter 趋势获取失败:', error.response?.data || error.message);
    if (isTwitterDiscontinued(error)) return [];
  }

  return trends.length > 0 ? trends : getMockTwitterTrends();
}

// ==================== 国内社交媒体爬虫 ====================

// 知乎热榜
async function getZhihuTrends() {
  const trends = [];

  try {
    const response = await axios.get(
      'https://www.zhihu.com/api/v3/feed/top-story/hot-lists/total?limit=50',
      {
        headers: {
          ...headers,
          'Referer': 'https://www.zhihu.com/',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        },
        timeout: 10000
      }
    );

    if (response.data?.data) {
      console.log(`📊 知乎API返回 ${response.data.data.length} 条数据`);
      for (const item of response.data.data.slice(0, 15)) {
        const title = item.target?.title || '知乎热榜';
        trends.push({
          title: title,
          summary: item.target?.excerpt || '',
          url: item.target?.url || `https://www.zhihu.com/question/${item.target?.id}`,
          source: '知乎',  // 确保 source 字段正确
          hotness: item.detail_text ? Math.min(100, parseInt(item.detail_text.replace(/[^0-9]/g, '')) || 70) : 70,
          category: '科技'
        });
      }
    }
  } catch (error) {
    console.log('知乎热榜获取失败:', error.message);
  }

  return trends;
}

// B站热搜
async function getBilibiliTrends() {
  const trends = [];

  try {
    const response = await axios.get(
      'https://s.search.bilibili.com/main/hotword',
      {
        headers,
        timeout: 10000
      }
    );

    if (response.data?.list) {
      for (const item of response.data.list.slice(0, 15)) {
        trends.push({
          title: item.keyword,
          summary: `热度: ${item.hot_value}`,
          url: `https://search.bilibili.com/all?keyword=${encodeURIComponent(item.keyword)}`,
          source: 'B站',
          hotness: Math.min(100, Math.floor((item.hot_value || 0) / 1000) + 50),
          category: '科技'
        });
      }
    }
  } catch (error) {
    console.log('B站热搜获取失败:', error.message);
  }

  return trends;
}

// 百度热搜
async function getBaiduTrends() {
  const trends = [];

  try {
    const response = await axios.get(
      'https://top.baidu.com/board?tab=realtime',
      {
        headers,
        timeout: 10000
      }
    );

    const $ = cheerio.load(response.data);
    $('.item-wrap').each((i, el) => {
      if (i >= 15) return;

      const title = $(el).find('.item-title').text().trim();
      const url = 'https://top.baidu.com' + $(el).find('.item-title').attr('href');
      const hotness = $(el).find('.item-desc').text().trim();

      if (title) {
        trends.push({
          title,
          summary: hotness,
          url: url || 'https://top.baidu.com/board?tab=realtime',
          source: '百度',
          hotness: Math.max(1, 100 - i * 5),
          category: '科技'
        });
      }
    });
  } catch (error) {
    console.log('百度热搜获取失败:', error.message);
  }

  return trends;
}

// 微博热搜
async function getWeiboTrends() {
  const trends = [];

  try {
    const response = await axios.get(
      'https://weibo.com/ajax/side/hotSearch',
      {
        headers: {
          ...headers,
          'Referer': 'https://weibo.com/'
        },
        timeout: 10000
      }
    );

    if (response.data?.data?.realtime) {
      for (const item of response.data.data.realtime.slice(0, 15)) {
        trends.push({
          title: item.word || item.note,
          summary: `热度: ${item.raw_hot}`,
          url: `https://s.weibo.com/weibo?q=${encodeURIComponent(item.word || item.note)}`,
          source: '微博',
          hotness: Math.min(100, Math.floor(Math.log10(item.raw_hot || 1) * 20) + 50),
          category: '科技'
        });
      }
    }
  } catch (error) {
    console.log('微博热搜获取失败:', error.message);
  }

  return trends;
}

// 今日头条热榜
async function getToutiaoTrends() {
  const trends = [];

  try {
    const response = await axios.get(
      'https://www.toutiao.com/hot-event/hot_board/?origin=hot_board&widen=1',
      {
        headers: {
          ...headers,
          'Referer': 'https://www.toutiao.com/'
        },
        timeout: 10000
      }
    );

    if (response.data?.data) {
      for (const item of response.data.data.slice(0, 15)) {
        trends.push({
          title: item.Title || item.title,
          summary: item.ClusterId ? `话题ID: ${item.ClusterId}` : '',
          url: item.Url || `https://www.toutiao.com/ch/news_hot_search/`,
          source: '今日头条',
          hotness: item.HotValue ? Math.min(100, Math.floor(item.HotValue / 10000) + 50) : 70,
          category: '科技'
        });
      }
    }
  } catch (error) {
    console.log('今日头条热榜获取失败:', error.message);
  }

  return trends;
}

// 统一获取所有热点（新增的核心函数）
async function getAllTrends() {
  const allTrends = [];

  console.log('📡 正在获取多平台热点...');

  // 并行获取所有平台数据
  const results = await Promise.allSettled([
    getTwitterTrends(),
    getZhihuTrends(),
    getBilibiliTrends(),
    getBaiduTrends(),
    getWeiboTrends(),
    getToutiaoTrends(),
    getWebTrends()
  ]);

  // 合并结果
  for (const result of results) {
    if (result.status === 'fulfilled' && result.value) {
      allTrends.push(...result.value);
    }
  }

  console.log(`📊 共获取 ${allTrends.length} 条热点`);

  return allTrends.length > 0 ? allTrends : getMockTrends();
}

// ==================== 关键词搜索（多平台）====================

// 知乎搜索
async function searchZhihu(keyword) {
  const results = [];

  try {
    // 模拟搜索 - 实际知乎没有公开搜索API，使用热榜作为补充
    const response = await axios.get(
      'https://www.zhihu.com/api/v3/feed/top-story/hot-lists/total?limit=50',
      {
        headers: {
          ...headers,
          'Referer': 'https://www.zhihu.com/'
        },
        timeout: 10000
      }
    );

    if (response.data?.data) {
      const keywordLower = keyword.toLowerCase();
      for (const item of response.data.data) {
        const title = item.target?.title || '';
        if (title.toLowerCase().includes(keywordLower)) {
          results.push({
            title: title,
            summary: item.target?.excerpt || '',
            url: item.target?.url || `https://www.zhihu.com/question/${item.target?.id}`,
            source: '知乎',
            hotness: item.detail_text ? Math.min(100, parseInt(item.detail_text) || 70) : 70
          });
        }
      }
    }
  } catch (error) {
    console.log('知乎搜索失败:', error.message);
  }

  return results;
}

// B站搜索
async function searchBilibili(keyword) {
  const results = [];

  try {
    const response = await axios.get(
      `https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword=${encodeURIComponent(keyword)}&page=1&page_size=10`,
      {
        headers: {
          ...headers,
          'Referer': 'https://www.bilibili.com/'
        },
        timeout: 10000
      }
    );

    if (response.data?.data?.result) {
      for (const item of response.data.data.result.slice(0, 10)) {
        results.push({
          title: item.title.replace(/<[^>]+>/g, ''), // 去除HTML标签
          summary: item.description || '',
          url: `https://www.bilibili.com/video/${item.bvid}`,
          source: 'B站',
          hotness: Math.min(100, Math.floor((item.play || 0) / 1000) + 50)
        });
      }
    }
  } catch (error) {
    console.log('B站搜索失败:', error.message);
  }

  return results;
}

// 小红书搜索（模拟）
async function searchXiaohongshu(keyword) {
  const results = [];

  // 注意：小红书没有公开API，这里尝试模拟搜索
  // 实际可能需要使用其他方式
  try {
    // 小红书搜索通常需要登录态，这里返回空结果
    // 如果有接口可以添加
    console.log('小红书搜索: 暂无公开API支持');
  } catch (error) {
    console.log('小红书搜索失败:', error.message);
  }

  return results;
}

// 百度搜索（用于关键词匹配）
async function searchBaidu(keyword) {
  const results = [];

  try {
    const response = await axios.get(
      `https://www.baidu.com/s?wd=${encodeURIComponent(keyword)}&rn=10`,
      {
        headers,
        timeout: 10000
      }
    );

    const $ = cheerio.load(response.data);
    $('#content_left .result').each((i, el) => {
      if (i >= 10) return;

      const title = $(el).find('h3 a').text().trim();
      const url = $(el).find('h3 a').attr('href');
      const summary = $(el).find('.c-abstract').text().trim();

      if (title && url) {
        results.push({
          title: title.slice(0, 200),
          summary: summary.slice(0, 300),
          url: url,
          source: '百度',
          hotness: Math.floor(Math.random() * 40) + 60
        });
      }
    });
  } catch (error) {
    console.log('百度搜索失败:', error.message);
  }

  return results;
}

// 微博搜索
async function searchWeibo(keyword) {
  const results = [];

  try {
    const response = await axios.get(
      `https://s.weibo.com/weibo?q=${encodeURIComponent(keyword)}&sort=hot&page=1`,
      {
        headers: {
          ...headers,
          'Referer': 'https://weibo.com/'
        },
        timeout: 10000
      }
    );

    const $ = cheerio.load(response.data);
    $('.card-article').each((i, el) => {
      if (i >= 10) return;

      const title = $(el).find('.txt').text().trim();
      const url = 'https:' + $(el).find('.txt a').attr('href');
      const summary = $(el).find('.txt').text().trim();

      if (title) {
        results.push({
          title: title.slice(0, 200),
          summary: summary.slice(0, 200),
          url: url || `https://s.weibo.com/weibo?q=${encodeURIComponent(keyword)}`,
          source: '微博',
          hotness: Math.floor(Math.random() * 30) + 70
        });
      }
    });
  } catch (error) {
    console.log('微博搜索失败:', error.message);
  }

  return results;
}

// 统一的关键词搜索函数（搜索所有平台）
async function searchAll(keyword) {
  const allResults = [];

  console.log(`🔍 全平台搜索: ${keyword}`);

  // 并行搜索所有平台
  const results = await Promise.allSettled([
    searchWeb(keyword),
    searchTwitter(keyword),
    searchZhihu(keyword),
    searchBilibili(keyword),
    searchBaidu(keyword),
    searchWeibo(keyword)
  ]);

  // 合并结果
  for (const result of results) {
    if (result.status === 'fulfilled' && result.value) {
      allResults.push(...result.value);
    }
  }

  console.log(`📊 全平台搜索到 ${allResults.length} 条结果`);

  return allResults;
}

// ==================== 模拟数据 ====================

function getMockSearchResults(keyword) {
  return [
    {
      title: `${keyword} 领域重大突破！最新研究显示...`,
      summary: '近日，相关领域研究人员发布了最新成果，引起广泛关注...',
      url: 'https://example.com/1',
      source: 'Web',
      hotness: 85
    },
    {
      title: `深度解读: ${keyword} 的最新发展趋势`,
      summary: '本文深入分析了当前的发展态势和未来方向...',
      url: 'https://example.com/2',
      source: 'Web',
      hotness: 75
    },
    {
      title: `${keyword} 新品发布，行业迎来新变革`,
      summary: '今日，相关企业发布了最新产品，引发市场热议...',
      url: 'https://example.com/3',
      source: 'Web',
      hotness: 70
    }
  ];
}

function getMockTwitterResults(keyword) {
  return [
    {
      title: `刚刚发布的重大消息：${keyword} 领域又有新动向！`,
      summary: '',
      url: 'https://twitter.com/example/status/1',
      source: 'Twitter',
      hotness: 80
    },
    {
      title: `关于 ${keyword} 的深度讨论：技术前景如何？`,
      summary: '',
      url: 'https://twitter.com/example/status/2',
      source: 'Twitter',
      hotness: 65
    }
  ];
}

function getMockTrends() {
  return [
    {
      title: 'OpenAI 发布 GPT-5 预览版本',
      url: 'https://openai.com/blog/gpt5',
      source: 'Web',
      hotness: 98,
      category: 'AI'
    },
    {
      title: 'Claude 3.5 新功能上线，性能大幅提升',
      url: 'https://anthropic.com/claude-3-5',
      source: 'Web',
      hotness: 95,
      category: 'AI'
    },
    {
      title: 'GitHub Copilot 更新：支持更多编程语言',
      url: 'https://github.com/features/copilot',
      source: 'Web',
      hotness: 88,
      category: '编程'
    },
    {
      title: 'Meta 开源 Llama 4，性能超越 GPT-4',
      url: 'https://ai.meta.com/llama',
      source: 'Web',
      hotness: 92,
      category: 'AI'
    },
    {
      title: 'Google 发布 Gemini 2.0 Ultra',
      url: 'https://deepmind.google/gemini',
      source: 'Web',
      hotness: 90,
      category: 'AI'
    },
    {
      title: 'AI 编程工具 Cursor 获 5000 万美元融资',
      url: 'https://cursor.sh',
      source: 'Web',
      hotness: 75,
      category: '编程'
    },
    {
      title: '英伟达发布新一代 AI 芯片 H200',
      url: 'https://nvidia.com/h200',
      source: 'Web',
      hotness: 85,
      category: '科技'
    },
    {
      title: 'Stack Overflow 发布 AI 编程助手',
      url: 'https://stackoverflow.ai',
      source: 'Web',
      hotness: 70,
      category: '编程'
    }
  ];
}

function getMockTwitterTrends() {
  return [
    {
      title: '@sama: 我们刚刚发布了 GPT-5，内部测试效果惊人！',
      url: 'https://twitter.com/sama/status/1',
      source: 'Twitter',
      hotness: 95,
      category: 'AI'
    },
    {
      title: '@elonmusk: xAI 正在训练最大的模型，马上就完成',
      url: 'https://twitter.com/elonmusk/status/2',
      source: 'Twitter',
      hotness: 88,
      category: 'AI'
    },
    {
      title: '@AndrewYNg: AI 教育的未来在哪里？',
      url: 'https://twitter.com/AndrewYNg/status/3',
      source: 'Twitter',
      hotness: 72,
      category: 'AI'
    }
  ];
}

module.exports = {
  searchWeb,
  getWebTrends,
  searchTwitter,
  getTwitterTrends,
  getAllTrends,
  searchAll,
  // 国内平台
  getZhihuTrends,
  getBilibiliTrends,
  getBaiduTrends,
  getWeiboTrends,
  getToutiaoTrends,
  // 搜索
  searchZhihu,
  searchBilibili,
  searchXiaohongshu,
  searchBaidu,
  searchWeibo
};
