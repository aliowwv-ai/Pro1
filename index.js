// ✨ منع كل تحذيرات Deprecation
process.removeAllListeners('warning');
process.on('warning', e => {});

const { 
  Client, 
  GatewayIntentBits, 
  Partials, 
  SlashCommandBuilder, 
  Routes, 
  PermissionFlagsBits, 
  EmbedBuilder, 
  Colors,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} = require('discord.js');

const { REST } = require('@discordjs/rest');
const fs = require('fs');
const express = require('express');

const app = express();
const PORT = process.env.PORT || 3000;

app.get('/', (req, res) => res.send('Bot is alive'));
app.listen(PORT, () => console.log(`🌍 Web server running on port ${PORT}`));

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.MessageContent
  ],
  partials: [Partials.Message, Partials.Channel, Partials.Reaction]
});

const TOKEN = process.env.TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

let data = { users: {}, responses: {} };
if (fs.existsSync("data.json")) {
  const rawData = JSON.parse(fs.readFileSync("data.json"));
  // التأكد من هيكلة البيانات القديمة والجديدة
  data.users = rawData.users || rawData; 
  data.responses = rawData.responses || {};
}

function saveData() {
  fs.writeFileSync("data.json", JSON.stringify(data, null, 2));
}

function ensureUser(id) {
  if (!data.users[id]) data.users[id] = { balance: 0, level: 0, lastReaction: 0, lastDaily: 0 };
}

function checkLevelUp(userId) {
  const user = data.users[userId];
  const newLevel = Math.floor(user.balance / 100);
  if (newLevel > user.level) user.level = newLevel;
}

// 💎 إعداد الـ Slash Commands
client.once("ready", async () => {
  console.log(`Logged in as ${client.user.tag}`);

  const commands = [
    new SlashCommandBuilder()
      .setName('resetcoins')
      .setDescription('Reset user coins')
      .addUserOption(o => o.setName('user').setDescription('User').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    new SlashCommandBuilder()
      .setName('addcoins')
      .setDescription('Add coins to user')
      .addUserOption(o => o.setName('user').setDescription('User').setRequired(true))
      .addIntegerOption(o => o.setName('amount').setDescription('Amount').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    new SlashCommandBuilder()
      .setName('send')
      .setDescription('ارسال رسالة احترافية')
      .addChannelOption(o => o.setName('room').setDescription('اختار الروم').setRequired(true))
      .addStringOption(o => o.setName('message').setDescription('اكتب الرسالة').setRequired(true))
      .addStringOption(o => o.setName('type').setDescription('نوع الرسالة').setRequired(true)
        .addChoices({ name: 'عادي', value: 'normal' }, { name: 'Embed', value: 'embed' }))
      .addStringOption(o => o.setName('title').setDescription('عنوان الامبيد'))
      .addStringOption(o => o.setName('color').setDescription('لون الامبيد مثال: Red'))
      .addStringOption(o => o.setName('image').setDescription('رابط صورة'))
      .addStringOption(o => o.setName('buttontext').setDescription('اسم الزر'))
      .addStringOption(o => o.setName('buttonlink').setDescription('رابط الزر')),

    // 🆕 أوامر الردود التلقائية
    new SlashCommandBuilder()
      .setName('add-response')
      .setDescription('إضافة رد تلقائي جديد')
      .addStringOption(o => o.setName('word').setDescription('الكلمة المفتاحية').setRequired(true))
      .addStringOption(o => o.setName('reply').setDescription('الرد').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

    new SlashCommandBuilder()
      .setName('remove-response')
      .setDescription('حذف رد تلقائي')
      .addStringOption(o => o.setName('word').setDescription('الكلمة التي تريد حذف ردها').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

    new SlashCommandBuilder()
      .setName('list-responses')
      .setDescription('عرض قائمة الردود التلقائية')

  ].map(c => c.toJSON());

  const rest = new REST({ version: '10' }).setToken(TOKEN);
  try {
    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });
    console.log("Slash commands registered successfully");
  } catch (error) {
    console.error(error);
  }
});

// 💎 عملة من الريأكشن
client.on("messageReactionAdd", (reaction, user) => {
  if (user.bot) return;
  ensureUser(user.id);

  const now = Date.now();
  if (now - data.users[user.id].lastReaction < 10000) return;
  data.users[user.id].lastReaction = now;

  let earned = Math.random() <= 0.05 ? 5 : 1;
  data.users[user.id].balance += earned;
  checkLevelUp(user.id);
  saveData();
});

// 💬 نظام الرسائل (الأوامر القديمة + الردود التلقائية)
client.on("messageCreate", async (message) => {
  if (message.author.bot) return;

  // 🤖 فحص الردود التلقائية
  if (data.responses && data.responses[message.content]) {
    return message.reply(data.responses[message.content]);
  }

  ensureUser(message.author.id);

  if (message.content === "!c") {
    return message.reply(`💎 رصيدك: ${data.users[message.author.id].balance}\n👑 لفل: ${data.users[message.author.id].level}`);
  }

  if (message.content === "!top") {
    const sorted = Object.entries(data.users).sort((a,b) => b[1].balance - a[1].balance).slice(0,10);
    const embed = new EmbedBuilder()
      .setTitle("🏆 Top 10 Users")
      .setColor(Colors.Gold)
      .setDescription(sorted.map((u,i)=> `${i+1}- <@${u[0]}> | 💎 ${u[1].balance} | 👑 ${u[1].level}`).join("\n"));
    return message.reply({ embeds: [embed] });
  }

  if (message.content.startsWith("!t")) {
    const args = message.content.split(" ");
    const member = message.mentions.users.first();
    const amount = parseInt(args[2]);

    if (!member || isNaN(amount) || amount <=0) return message.reply("الاستخدام: !t @user 100");
    ensureUser(member.id);

    if (data.users[message.author.id].balance < amount) return message.reply("رصيدك لا يكفي ❌");

    data.users[message.author.id].balance -= amount;
    data.users[member.id].balance += amount;
    checkLevelUp(member.id);
    saveData();

    return message.reply(`تم التحويل ✅`);
  }

  if (message.content === "!daily") {
    const now = Date.now();
    if (now - data.users[message.author.id].lastDaily < 86400000)
      return message.reply("💎 يمكنك أخذ الـ daily كل 24 ساعة فقط!");

    data.users[message.author.id].balance += 10;
    data.users[message.author.id].lastDaily = now;
    checkLevelUp(message.author.id);
    saveData();

    return message.reply("🎁 تم أخذ 10 💎 اليوم!");
  }
  
  // (بقية أوامر !shop و !buy تبقى كما هي مع تغيير data إلى data.users)
});

// ⚙️ معالج التفاعلات (Slash Commands)
client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;

  const { commandName, options } = interaction;

  if (commandName === "resetcoins") {
    const user = options.getUser("user");
    ensureUser(user.id);
    data.users[user.id].balance = 0;
    data.users[user.id].level = 0;
    saveData();
    return interaction.reply(`تم تصفير ${user.username}`);
  }

  if (commandName === "addcoins") {
    const user = options.getUser("user");
    const amount = options.getInteger("amount");
    ensureUser(user.id);
    data.users[user.id].balance += amount;
    checkLevelUp(user.id);
    saveData();
    return interaction.reply(`تم إضافة ${amount} 💎`);
  }

  // 🆕 منطق الردود التلقائية
  if (commandName === "add-response") {
    const word = options.getString("word");
    const reply = options.getString("reply");
    data.responses[word] = reply;
    saveData();
    return interaction.reply(`✅ تم إضافة الرد التلقائي بنجاح!\nالكلمة: **${word}**\nالرد: **${reply}**`);
  }

  if (commandName === "remove-response") {
    const word = options.getString("word");
    if (!data.responses[word]) return interaction.reply({ content: "❌ هذه الكلمة غير موجودة أصلاً", ephemeral: true });
    delete data.responses[word];
    saveData();
    return interaction.reply(`✅ تم حذف الرد التلقائي للكلمة: **${word}**`);
  }

  if (commandName === "list-responses") {
    const entries = Object.entries(data.responses);
    if (entries.length === 0) return interaction.reply("لا توجد ردود تلقائية مضافة حالياً.");
    
    const embed = new EmbedBuilder()
      .setTitle("📋 قائمة الردود التلقائية")
      .setColor(Colors.Blue)
      .setDescription(entries.map(([word, reply]) => `🔹 **${word}** -> ${reply}`).join("\n"));
    
    return interaction.reply({ embeds: [embed] });
  }

  // 🔹 /send PRO
  if (commandName === "send") {
    const channel = options.getChannel("room");
    const msg = options.getString("message");
    const type = options.getString("type");
    const title = options.getString("title");
    const color = options.getString("color") || "Blue";
    const image = options.getString("image");
    const bText = options.getString("buttontext");
    const bLink = options.getString("buttonlink");

    let components = [];
    if (bText && bLink) {
      const button = new ButtonBuilder().setLabel(bText).setStyle(ButtonStyle.Link).setURL(bLink);
      components.push(new ActionRowBuilder().addComponents(button));
    }

    if (type === "embed") {
      const embed = new EmbedBuilder().setDescription(msg).setColor(color);
      if (title) embed.setTitle(title);
      if (image) embed.setImage(image);
      await channel.send({ embeds: [embed], components });
    } else {
      await channel.send({ content: msg, components });
    }
    await interaction.reply({ content: "✅ تم ارسال الرسالة بنجاح", ephemeral: true });
  }
});

client.login(TOKEN);
    
