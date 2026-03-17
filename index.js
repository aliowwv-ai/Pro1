// ✨ منع تحذيرات Deprecation
process.removeAllListeners('warning');
process.on('warning', e => {});

const { 
  Client, GatewayIntentBits, Partials, SlashCommandBuilder, 
  Routes, PermissionFlagsBits, EmbedBuilder, Colors,
  ActionRowBuilder, ButtonBuilder, ButtonStyle 
} = require('discord.js');

const { REST } = require('@discordjs/rest');
const mongoose = require('mongoose');
const express = require('express');

// --- إعداد السيرفر للـ Uptime ---
const app = express();
app.get('/', (req, res) => res.send('Bot is online via MongoDB!'));
app.listen(process.env.PORT || 3000);

// --- إعداد قاعدة البيانات (MongoDB) ---
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('✅ متصل بقاعدة بيانات MongoDB'))
  .catch(err => console.error('❌ خطأ في اتصال MongoDB:', err));

const DataSchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true },
  users: { type: Object, default: {} },
  responses: { type: Object, default: {} }
});

const DataModel = mongoose.model('BotData', DataSchema);

// --- إعداد البوت ---
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMessageReactions, GatewayIntentBits.GuildMembers,
    GatewayIntentBits.MessageContent
  ],
  partials: [Partials.Message, Partials.Channel, Partials.Reaction]
});

const { TOKEN, CLIENT_ID, GUILD_ID } = process.env;
let data = { users: {}, responses: {} };

// دالة لجلب البيانات
async function loadData() {
  let dbData = await DataModel.findOne({ guildId: GUILD_ID });
  if (!dbData) {
    dbData = await DataModel.create({ guildId: GUILD_ID });
  }
  data = dbData;
}

// دالة لحفظ البيانات
async function saveData() {
  await DataModel.findOneAndUpdate({ guildId: GUILD_ID }, { 
    users: data.users, 
    responses: data.responses 
  });
}

function ensureUser(id) {
  if (!data.users[id]) data.users[id] = { balance: 0, level: 0, lastReaction: 0, lastDaily: 0 };
}

// --- أحداث البوت ---
client.once("ready", async () => {
  await loadData();
  console.log(`Logged in as ${client.user.tag}`);

  const commands = [
    new SlashCommandBuilder().setName('add-response').setDescription('إضافة رد تلقائي').addStringOption(o => o.setName('word').setDescription('الكلمة').setRequired(true)).addStringOption(o => o.setName('reply').setDescription('الرد').setRequired(true)).setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
    new SlashCommandBuilder().setName('list-responses').setDescription('عرض الردود'),
    new SlashCommandBuilder().setName('remove-response').setDescription('حذف رد').addStringOption(o => o.setName('word').setDescription('الكلمة').setRequired(true)).setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
    new SlashCommandBuilder().setName('addcoins').setDescription('إضافة عملات').addUserOption(o => o.setName('user').setRequired(true)).addIntegerOption(o => o.setName('amount').setRequired(true)).setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  ].map(c => c.toJSON());

  const rest = new REST({ version: '10' }).setToken(TOKEN);
  await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });
});

client.on("messageCreate", async (message) => {
  if (message.author.bot) return;

  // 1. فحص الردود التلقائية
  if (data.responses && data.responses[message.content]) {
    return message.reply(data.responses[message.content]);
  }

  // 2. نظام العملات
  ensureUser(message.author.id);
  if (message.content === "!c") {
    return message.reply(`💎 رصيدك: ${data.users[message.author.id].balance}\n👑 لفل: ${data.users[message.author.id].level}`);
  }
});

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === "add-response") {
    const word = interaction.options.getString("word");
    const reply = interaction.options.getString("reply");
    data.responses[word] = reply;
    await saveData(); // حفظ دائم في السحاب
    return interaction.reply(`✅ تم الحفظ: **${word}**`);
  }

  if (interaction.commandName === "list-responses") {
    const list = Object.entries(data.responses).map(([w, r]) => `• **${w}** -> ${r}`).join('\n') || "لا يوجد ردود.";
    return interaction.reply({ embeds: [new EmbedBuilder().setTitle("الردود التلقائية").setDescription(list)] });
  }

  if (interaction.commandName === "remove-response") {
    const word = interaction.options.getString("word");
    delete data.responses[word];
    await saveData();
    return interaction.reply(`🗑️ تم حذف: ${word}`);
  }

  if (interaction.commandName === "addcoins") {
    const user = interaction.options.getUser("user");
    const amount = interaction.options.getInteger("amount");
    ensureUser(user.id);
    data.users[user.id].balance += amount;
    await saveData();
    return interaction.reply(`✅ تم إضافة ${amount} لـ ${user.username}`);
  }
});

client.login(TOKEN);
                                   
