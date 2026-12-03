/**
 * 菜品分类体系
 * 数据来源：调研 www.xiangha.cn 官网 /caipu/fenlei 分类页整理
 * key 用于调用官网 relateList 接口的关键词参数
 */

const CATEGORIES = {
  caishi: {
    id: 'caishi',
    name: '菜式',
    icon: '🍚',
    color: '#FF8A4C',
    items: [
      { name: '家常菜', key: '家常菜' },
      { name: '素菜', key: '素菜' },
      { name: '凉菜', key: '凉菜' },
      { name: '下饭菜', key: '下饭菜' },
      { name: '面食', key: '面食' },
      { name: '汤羹', key: '汤羹' },
      { name: '粥', key: '粥' },
      { name: '热菜', key: '热菜' },
      { name: '荤菜', key: '荤菜' },
      { name: '水产海鲜', key: '水产海鲜' },
      { name: '零食', key: '零食' },
      { name: '饮料', key: '饮料' }
    ]
  },
  caixi: {
    id: 'caixi',
    name: '菜系',
    icon: '🌶️',
    color: '#E8541F',
    items: [
      { name: '川菜', key: '川菜' },
      { name: '粤菜', key: '粤菜' },
      { name: '湘菜', key: '湘菜' },
      { name: '鲁菜', key: '鲁菜' },
      { name: '浙菜', key: '浙菜' },
      { name: '苏菜', key: '苏菜' },
      { name: '闽菜', key: '闽菜' },
      { name: '徽菜', key: '徽菜' },
      { name: '东北菜', key: '东北菜' },
      { name: '京菜', key: '京菜' },
      { name: '本帮菜', key: '本帮菜' },
      { name: '客家菜', key: '客家菜' },
      { name: '西餐', key: '西餐' },
      { name: '日韩料理', key: '日韩料理' },
      { name: '清真', key: '清真' }
    ]
  },
  hongbei: {
    id: 'hongbei',
    name: '烘焙',
    icon: '🎂',
    color: '#FFB03A',
    items: [
      { name: '蛋糕', key: '蛋糕' },
      { name: '面包', key: '面包' },
      { name: '饼干', key: '饼干' },
      { name: '披萨', key: '披萨' },
      { name: '蛋挞', key: '蛋挞' },
      { name: '曲奇', key: '曲奇' },
      { name: '月饼', key: '月饼' },
      { name: '慕斯', key: '慕斯' },
      { name: '吐司', key: '吐司' },
      { name: '泡芙', key: '泡芙' },
      { name: '马卡龙', key: '马卡龙' },
      { name: '提拉米苏', key: '提拉米苏' }
    ]
  },
  zhushi: {
    id: 'zhushi',
    name: '主食',
    icon: '🍜',
    color: '#FF7A45',
    items: [
      { name: '炒饭', key: '炒饭' },
      { name: '面条', key: '面条' },
      { name: '饺子', key: '饺子' },
      { name: '馒头', key: '馒头' },
      { name: '包子', key: '包子' },
      { name: '寿司', key: '寿司' },
      { name: '饼', key: '饼' },
      { name: '粥品', key: '粥品' },
      { name: '炒面', key: '炒面' },
      { name: '馄饨', key: '馄饨' },
      { name: '汤圆', key: '汤圆' },
      { name: '意大利面', key: '意大利面' }
    ]
  },
  qiju: {
    id: 'qiju',
    name: '器具',
    icon: '🍲',
    color: '#FA641E',
    items: [
      { name: '烤箱', key: '烤箱' },
      { name: '电饭煲', key: '电饭煲' },
      { name: '空气炸锅', key: '空气炸锅' },
      { name: '砂锅', key: '砂锅' },
      { name: '微波炉', key: '微波炉' },
      { name: '高压锅', key: '高压锅' },
      { name: '电饼铛', key: '电饼铛' },
      { name: '面包机', key: '面包机' },
      { name: '破壁机', key: '破壁机' },
      { name: '蒸锅', key: '蒸锅' },
      { name: '炒锅', key: '炒锅' },
      { name: '火锅', key: '火锅' }
    ]
  },
  fangshi: {
    id: 'fangshi',
    name: '烹饪方式',
    icon: '🔥',
    color: '#E8541F',
    items: [
      { name: '炒', key: '炒' },
      { name: '蒸', key: '蒸' },
      { name: '煮', key: '煮' },
      { name: '红烧', key: '红烧' },
      { name: '煎', key: '煎' },
      { name: '炸', key: '炸' },
      { name: '炖', key: '炖' },
      { name: '凉拌', key: '凉拌' },
      { name: '烘焙', key: '烘焙' },
      { name: '焖', key: '焖' },
      { name: '煲', key: '煲' },
      { name: '卤', key: '卤' }
    ]
  },
  shicai: {
    id: 'shicai',
    name: '食材',
    icon: '🥬',
    color: '#52A460',
    items: [
      { name: '猪肉', key: '猪肉' },
      { name: '牛肉', key: '牛肉' },
      { name: '鸡肉', key: '鸡肉' },
      { name: '鱼', key: '鱼' },
      { name: '虾', key: '虾' },
      { name: '鸡蛋', key: '鸡蛋' },
      { name: '豆腐', key: '豆腐' },
      { name: '土豆', key: '土豆' },
      { name: '茄子', key: '茄子' },
      { name: '西红柿', key: '西红柿' },
      { name: '西兰花', key: '西兰花' },
      { name: '排骨', key: '排骨' }
    ]
  },
  liaoli: {
    id: 'liaoli',
    name: '健康食疗',
    icon: '💚',
    color: '#3FA66B',
    items: [
      { name: '减肥', key: '减肥' },
      { name: '养胃', key: '养胃' },
      { name: '补钙', key: '补钙' },
      { name: '补血', key: '补血' },
      { name: '降血压', key: '降血压' },
      { name: '清热', key: '清热' },
      { name: '润肺', key: '润肺' },
      { name: '美容', key: '美容' },
      { name: '孕妇', key: '孕妇' },
      { name: '儿童', key: '儿童' },
      { name: '老人', key: '老人' },
      { name: '早餐', key: '早餐' }
    ]
  }
};

// 热门搜索词（基于官网热门菜谱整理）
const HOT_KEYWORDS = ['红烧肉', '糖醋排骨', '番茄炒蛋', '可乐鸡翅', '麻婆豆腐', '鱼香肉丝', '宫保鸡丁', '酸菜鱼', '蒜蓉西兰花', '土豆丝'];

// 首页推荐分类（作为首页推荐数据源）
const HOME_RECOMMEND = ['家常菜', '川菜', '红烧', '蛋糕', '炒饭', '凉拌'];

module.exports = { CATEGORIES, HOT_KEYWORDS, HOME_RECOMMEND };
