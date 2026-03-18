const { Client, GatewayIntentBits, Partials, SlashCommandBuilder, Routes, EmbedBuilder } = require('discord.js');
const { REST } = require('@discordjs/rest');
const { Pool } = require('pg');
const express = require('express');

// --- إعداد السيرفر للـ Uptime ---
const app = express();
app.get('/', (req, res) => res.send('Bot is Live!'));
app.listen(process.env.PORT || 3000);

// --- البيانات (مكتوبة كنصوص صريحة لضمان التشغيل) ---
const TOKEN = "MTE1NTkyMDg0MDUyNTg5Mzc3Mw.GNOHeu.JlXsbRwtHkO7UhmyEClzZu6ehuP1JZ4QxtABYo";
const CLIENT_ID = String("1155920840525893773");
const GUILD_ID = String("1282713448698085386");

// --- إعداد قاعدة بيانات PostgreSQL ---
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function initDB() {
  await pool.query(`CREATE TABLE IF NOT EXISTS bot_data (guild_id TEXT PRIMARY KEY, users JSONB DEFAULT '{}', responses JSONB DEFAULT '{}')`);
  console.log('✅ PostgreSQL Database Initialized');
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildMembers],
  partials: [Partials.Message, Partials.Channel]
});

client.once("ready", async () => {
  await initDB();
  console.log(`Logged in as ${client.user.tag}`);

  const commands = [
    new SlashCommandBuilder().setName('add-response').setDescription('إضافة رد').addStringOption(o => o.setName('word').setDescription('الكلمة').setRequired(true)).addStringOption(o => o.setName('reply').setDescription('الرد').setRequired(true)),
    new SlashCommandBuilder().setName('list-responses').setDescription('عرض الردود')
  ].map(c => c.toJSON());

  const rest = new REST({ version: '10' }).setToken(TOKEN);
  try {
    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });
    console.log('✅ Slash Commands Registered!');
  } catch (e) {
    console.error('❌ Commands Error:', e);
  }
});

// دالة جلب البيانات
async function getGuildData(guildId) {
  const res = await pool.query('SELECT * FROM bot_data WHERE guild_id = $1', [guildId]);
  if (res.rows.length === 0) {
    const newRow = await pool.query('INSERT INTO bot_data (guild_id) VALUES ($1) RETURNING *', [guildId]);
    return newRow.rows[0];
  }
  return res.rows[0];
}

client.on("messageCreate", async (m) => {
  if (m.author.bot || !m.guildId) return;
  const data = await getGuildData(m.guildId);
  if (data.responses[m.content]) m.reply(data.responses[m.content]);
});

client.on("interactionCreate", async (i) => {
  if (!i.isChatInputCommand()) return;
  const data = await getGuildData(i.guildId);

  if (i.commandName === "add-response") {
    const word = i.options.getString("word");
    const reply = i.options.getString("reply");
    data.responses[word] = reply;
    await pool.query('UPDATE bot_data SET responses = $1 WHERE guild_id = $2', [data.responses, i.guildId]);
    return i.reply(`✅ تم حفظ الرد لـ: ${word}`);
  }

  if (i.commandName === "list-responses") {
    const list = Object.entries(data.responses).map(([w, r]) => `• **${w}** -> ${r}`).join('\n') || "فارغ";
    return i.reply({ embeds: [new EmbedBuilder().setTitle("الردود").setDescription(list)] });
  }
});

client.login(TOKEN);
      
