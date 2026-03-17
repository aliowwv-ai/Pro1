const { Client, GatewayIntentBits, Partials, SlashCommandBuilder, Routes, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { REST } = require('@discordjs/rest');
const { Pool } = require('pg');
const express = require('express');

// --- إعداد السيرفر للـ Uptime ---
const app = express();
app.get('/', (req, res) => res.send('Bot is Live with PostgreSQL!'));
app.listen(process.env.PORT || 3000);

// --- البيانات التي قدمتها ---
const TOKEN = "MTE1NTkyMDg0MDUyNTg5Mzc3Mw.GNOHeu.JlXsbRwtHkO7UhmyEClzZu6ehuP1JZ4QxtABYo";
const CLIENT_ID = "1155920840525893773";
const GUILD_ID = "1282713448698085386";

// --- إعداد قاعدة بيانات PostgreSQL ---
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

// دالة لإنشاء الجداول عند التشغيل الأول
async function initDB() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS bot_data (
        guild_id TEXT PRIMARY KEY,
        users JSONB DEFAULT '{}',
        responses JSONB DEFAULT '{}'
      )
    `);
    console.log('✅ PostgreSQL Database Initialized');
  } catch (err) {
    console.error('❌ Database Init Error:', err);
  }
}

// --- إعداد البوت ---
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds, 
    GatewayIntentBits.GuildMessages, 
    GatewayIntentBits.MessageContent, 
    GatewayIntentBits.GuildMembers
  ],
  partials: [Partials.Message, Partials.Channel]
});

client.once("ready", async () => {
  await initDB();
  console.log(`Logged in as ${client.user.tag}`);

  // تسجيل الأوامر
  const commands = [
    new SlashCommandBuilder().setName('add-response').setDescription('إضافة رد تلقائي').addStringOption(o => o.setName('word').setRequired(true)).addStringOption(o => o.setName('reply').setRequired(true)),
    new SlashCommandBuilder().setName('list-responses').setDescription('عرض الردود المحفوظة'),
    new SlashCommandBuilder().setName('addcoins').setDescription('إضافة عملات لمستخدم').addUserOption(o => o.setName('user').setRequired(true)).addIntegerOption(o => o.setName('amount').setRequired(true))
  ].map(c => c.toJSON());

  const rest = new REST({ version: '10' }).setToken(TOKEN);
  try {
    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });
    console.log('✅ Slash Commands Registered Successfully');
  } catch (error) {
    console.error('❌ Slash Commands Error:', error);
  }
});

// دالة مساعدة لجلب بيانات السيرفر
async function getGuildData(guildId) {
  const res = await pool.query('SELECT * FROM bot_data WHERE guild_id = $1', [guildId]);
  if (res.rows.length === 0) {
    const newRow = await pool.query('INSERT INTO bot_data (guild_id) VALUES ($1) RETURNING *', [guildId]);
    return newRow.rows[0];
  }
  return res.rows[0];
}

client.on("messageCreate", async (message) => {
  if (message.author.bot || !message.guildId) return;
  
  const data = await getGuildData(message.guildId);

  // الردود التلقائية
  if (data.responses && data.responses[message.content]) {
    return message.reply(data.responses[message.content]);
  }

  // نظام العملات البسيط
  if (message.content === "!c") {
    const userData = data.users[message.author.id] || { balance: 0 };
    return message.reply(`💎 رصيدك الحالي: ${userData.balance} عملة`);
  }
});

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  const data = await getGuildData(interaction.guildId);

  if (interaction.commandName === "add-response") {
    const word = interaction.options.getString("word");
    const reply = interaction.options.getString("reply");
    data.responses[word] = reply;
    await pool.query('UPDATE bot_data SET responses = $1 WHERE guild_id = $2', [data.responses, interaction.guildId]);
    return interaction.reply(`✅ تم حفظ الرد: **${word}** سيتم الرد بـ **${reply}**`);
  }

  if (interaction.commandName === "list-responses") {
    const list = Object.entries(data.responses).map(([w, r]) => `• **${w}** -> ${r}`).join('\n') || "لا يوجد ردود محفوظة حتى الآن.";
    return interaction.reply({ embeds: [new EmbedBuilder().setTitle("قائمة الردود التلقائية").setDescription(list).setColor(0x00AE86)] });
  }

  if (interaction.commandName === "addcoins") {
    const user = interaction.options.getUser("user");
    const amount = interaction.options.getInteger("amount");
    if (!data.users[user.id]) data.users[user.id] = { balance: 0 };
    data.users[user.id].balance += amount;
    await pool.query('UPDATE bot_data SET users = $1 WHERE guild_id = $2', [data.users, interaction.guildId]);
    return interaction.reply(`✅ تمت إضافة ${amount} عملة إلى رصيد ${user.username}`);
  }
});

client.login(TOKEN).catch(err => console.error("❌ Login Error: Check your Token!", err));
      
