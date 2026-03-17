const { Client, GatewayIntentBits, Partials, SlashCommandBuilder, Routes, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { REST } = require('@discordjs/rest');
const { Pool } = require('pg');
const express = require('express');

// --- إعداد السيرفر للـ Uptime ---
const app = express();
app.get('/', (req, res) => res.send('Bot is Live with PostgreSQL!'));
app.listen(process.env.PORT || 3000);

// --- إعداد قاعدة بيانات PostgreSQL ---
const pool = new Pool({
  connectionString: process.env.DATABASE_URL, // Railway يوفر هذا المتغير تلقائياً
  ssl: { rejectUnauthorized: false }
});

// دالة لإنشاء الجداول عند التشغيل الأول
async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS bot_data (
      guild_id TEXT PRIMARY KEY,
      users JSONB DEFAULT '{}',
      responses JSONB DEFAULT '{}'
    )
  `);
  console.log('✅ PostgreSQL Database Initialized');
}

// --- إعداد البوت ---
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildMembers],
  partials: [Partials.Message, Partials.Channel]
});

const { TOKEN, CLIENT_ID, GUILD_ID } = process.env;

client.once("ready", async () => {
  await initDB();
  console.log(`Logged in as ${client.user.tag}`);

  const commands = [
    new SlashCommandBuilder().setName('add-response').setDescription('إضافة رد').addStringOption(o => o.setName('word').setRequired(true)).addStringOption(o => o.setName('reply').setRequired(true)),
    new SlashCommandBuilder().setName('list-responses').setDescription('عرض الردود'),
    new SlashCommandBuilder().setName('addcoins').setDescription('إضافة عملات').addUserOption(o => o.setName('user').setRequired(true)).addIntegerOption(o => o.setName('amount').setRequired(true))
  ].map(c => c.toJSON());

  const rest = new REST({ version: '10' }).setToken(TOKEN);
  await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });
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
  if (message.author.bot) return;
  const data = await getGuildData(message.guildId);

  // الردود التلقائية
  if (data.responses[message.content]) {
    return message.reply(data.responses[message.content]);
  }

  // نظام العملات البسيط
  if (message.content === "!c") {
    const userData = data.users[message.author.id] || { balance: 0 };
    return message.reply(`💎 رصيدك: ${userData.balance}`);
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
    return interaction.reply(`✅ تم حفظ الرد لـ: **${word}**`);
  }

  if (interaction.commandName === "list-responses") {
    const list = Object.entries(data.responses).map(([w, r]) => `• **${w}** -> ${r}`).join('\n') || "لا يوجد ردود.";
    return interaction.reply({ embeds: [new EmbedBuilder().setTitle("الردود").setDescription(list)] });
  }

  if (interaction.commandName === "addcoins") {
    const user = interaction.options.getUser("user");
    const amount = interaction.options.getInteger("amount");
    if (!data.users[user.id]) data.users[user.id] = { balance: 0 };
    data.users[user.id].balance += amount;
    await pool.query('UPDATE bot_data SET users = $1 WHERE guild_id = $2', [data.users, interaction.guildId]);
    return interaction.reply(`✅ تم إضافة ${amount} عملة لـ ${user.username}`);
  }
});

client.login(TOKEN);
  
